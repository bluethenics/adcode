// The Windows computer-use helper, C# 5 for .NET Framework 4.x. WindowsComputerHelper.ts has
// PowerShell compile it once per version and talks to it over stdin and stdout.
export const WINDOWS_HELPER_SOURCE = String.raw`// ADCode computer use, Windows helper. PowerShell compiles it with Add-Type (C# 5 on .NET
// Framework 4.x, which every Windows 10 and 11 install has), then it runs as one long-lived
// process: one JSON request per stdin line, one JSON answer per stdout line. Failure codes
// come from a fixed list so the server can count them; messages are for the agent only.
using System;
using System.Collections;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Automation;
using System.Windows.Forms;

namespace AdcodeComputer
{
    public sealed class ComputerException : Exception
    {
        public readonly string Code;
        public ComputerException(string code, string message) : base(message) { Code = code; }
    }

    internal sealed class Args
    {
        readonly Dictionary<string, object> values;
        public Args(Dictionary<string, object> values) { this.values = values ?? new Dictionary<string, object>(); }
        public bool Has(string key) { object v; return values.TryGetValue(key, out v) && v != null; }
        public object Raw(string key) { object v; return values.TryGetValue(key, out v) ? v : null; }
        public string Str(string key, string fallback)
        {
            object v = Raw(key);
            return v == null ? fallback : Convert.ToString(v, CultureInfo.InvariantCulture);
        }
        public double Num(string key, double fallback)
        {
            object v = Raw(key);
            if (v == null) return fallback;
            try { return Convert.ToDouble(v, CultureInfo.InvariantCulture); }
            catch (Exception) { throw new ComputerException("bad_request", key + " must be a number."); }
        }
        public int Int(string key, int fallback) { return (int)Math.Round(Num(key, fallback)); }
        public long Long(string key, long fallback) { return (long)Math.Round(Num(key, fallback)); }
        public bool Bool(string key, bool fallback)
        {
            object v = Raw(key);
            if (v == null) return fallback;
            if (v is bool) return (bool)v;
            throw new ComputerException("bad_request", key + " must be true or false.");
        }
        public List<int> Ints(string key)
        {
            List<int> list = new List<int>();
            IEnumerable items = Raw(key) as IEnumerable;
            if (items == null || Raw(key) is string) return list;
            foreach (object item in items) list.Add(Convert.ToInt32(item, CultureInfo.InvariantCulture));
            return list;
        }
        public List<string> Strs(string key)
        {
            List<string> list = new List<string>();
            IEnumerable items = Raw(key) as IEnumerable;
            if (items == null || Raw(key) is string) return list;
            foreach (object item in items) if (item != null) list.Add(Convert.ToString(item, CultureInfo.InvariantCulture));
            return list;
        }
        /** Text the server base64-encodes, so no console code page can change it. */
        public string Text(string key)
        {
            string encoded = Str(key, null);
            if (encoded == null) return null;
            try { return Encoding.UTF8.GetString(Convert.FromBase64String(encoded)); }
            catch (FormatException) { throw new ComputerException("bad_request", key + " must be base64."); }
        }
    }

    internal static class Native
    {
        [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X; public int Y; public POINT(int x, int y) { X = x; Y = y; } }
        [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }
        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        public struct MONITORINFOEX
        {
            public int cbSize; public RECT rcMonitor; public RECT rcWork; public uint dwFlags;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string szDevice;
        }
        [StructLayout(LayoutKind.Sequential)] public struct LASTINPUTINFO { public uint cbSize; public uint dwTime; }
        [StructLayout(LayoutKind.Sequential)] public struct CURSORINFO { public int cbSize; public int flags; public IntPtr hCursor; public POINT ptScreenPos; }
        [StructLayout(LayoutKind.Sequential)] public struct ICONINFO { public bool fIcon; public int xHotspot; public int yHotspot; public IntPtr hbmMask; public IntPtr hbmColor; }
        [StructLayout(LayoutKind.Sequential)] public struct BITMAP { public int bmType; public int bmWidth; public int bmHeight; public int bmWidthBytes; public ushort bmPlanes; public ushort bmBitsPixel; public IntPtr bmBits; }
        [StructLayout(LayoutKind.Sequential)] public struct SIZE { public int cx; public int cy; public SIZE(int cx, int cy) { this.cx = cx; this.cy = cy; } }
        [StructLayout(LayoutKind.Sequential, Pack = 1)] public struct BLENDFUNCTION { public byte BlendOp; public byte BlendFlags; public byte SourceConstantAlpha; public byte AlphaFormat; }
        [StructLayout(LayoutKind.Sequential)] public struct MOUSEINPUT { public int dx; public int dy; public int mouseData; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }
        [StructLayout(LayoutKind.Sequential)] public struct KEYBDINPUT { public ushort wVk; public ushort wScan; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }
        [StructLayout(LayoutKind.Sequential)] public struct HARDWAREINPUT { public uint uMsg; public ushort wParamL; public ushort wParamH; }
        [StructLayout(LayoutKind.Explicit)] public struct InputUnion { [FieldOffset(0)] public MOUSEINPUT mi; [FieldOffset(0)] public KEYBDINPUT ki; [FieldOffset(0)] public HARDWAREINPUT hi; }
        [StructLayout(LayoutKind.Sequential)] public struct INPUT { public uint type; public InputUnion U; }

        public delegate bool EnumWindowsProc(IntPtr hwnd, IntPtr lParam);
        public delegate bool MonitorEnumProc(IntPtr monitor, IntPtr hdc, ref RECT rect, IntPtr data);

        [DllImport("user32.dll", SetLastError = true)] public static extern bool SetProcessDpiAwarenessContext(IntPtr value);
        [DllImport("user32.dll")] public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr value);
        [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
        [DllImport("user32.dll")] public static extern bool EnumDisplayMonitors(IntPtr hdc, IntPtr clip, MonitorEnumProc proc, IntPtr data);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern bool GetMonitorInfo(IntPtr monitor, ref MONITORINFOEX info);
        [DllImport("user32.dll")] public static extern IntPtr MonitorFromWindow(IntPtr hwnd, uint flags);
        [DllImport("user32.dll")] public static extern IntPtr MonitorFromPoint(POINT pt, uint flags);
        [DllImport("shcore.dll")] public static extern int GetDpiForMonitor(IntPtr monitor, int type, out uint dpiX, out uint dpiY);
        [DllImport("user32.dll")] public static extern bool GetCursorPos(out POINT pt);
        [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
        [DllImport("user32.dll")] public static extern bool GetCursorInfo(ref CURSORINFO info);
        [DllImport("user32.dll")] public static extern bool GetIconInfo(IntPtr icon, out ICONINFO info);
        [DllImport("user32.dll")] public static extern bool DrawIconEx(IntPtr hdc, int x, int y, IntPtr icon, int w, int h, int step, IntPtr brush, int flags);
        [DllImport("gdi32.dll")] public static extern bool DeleteObject(IntPtr obj);
        [DllImport("gdi32.dll")] public static extern int GetObject(IntPtr obj, int size, out BITMAP bitmap);
        [DllImport("gdi32.dll")] public static extern IntPtr CreateCompatibleDC(IntPtr hdc);
        [DllImport("gdi32.dll")] public static extern bool DeleteDC(IntPtr hdc);
        [DllImport("gdi32.dll")] public static extern IntPtr SelectObject(IntPtr hdc, IntPtr obj);
        [DllImport("user32.dll", SetLastError = true)] public static extern bool UpdateLayeredWindow(IntPtr hwnd, IntPtr screen, IntPtr position, ref SIZE size, IntPtr source, ref POINT origin, int key, ref BLENDFUNCTION blend, int flags);
        [DllImport("user32.dll", SetLastError = true)] public static extern uint SendInput(uint count, INPUT[] inputs, int size);
        [DllImport("user32.dll")] public static extern bool GetLastInputInfo(ref LASTINPUTINFO info);
        [DllImport("kernel32.dll")] public static extern uint GetTickCount();
        [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hwnd);
        [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr hwnd);
        [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hwnd, int cmd);
        [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr hwnd, IntPtr after, int x, int y, int cx, int cy, uint flags);
        [DllImport("user32.dll")] public static extern bool SetWindowDisplayAffinity(IntPtr hwnd, uint affinity);
        [DllImport("user32.dll")] public static extern short GetAsyncKeyState(int vk);
        [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hwnd);
        [DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr hwnd);
        [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hwnd);
        [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr hwnd);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowTextLength(IntPtr hwnd);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr hwnd, StringBuilder text, int max);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr hwnd, StringBuilder text, int max);
        [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
        [DllImport("user32.dll", EntryPoint = "GetWindowLongPtrW")] static extern IntPtr GetWindowLongPtr64(IntPtr hwnd, int index);
        [DllImport("user32.dll", EntryPoint = "GetWindowLongW")] static extern int GetWindowLong32(IntPtr hwnd, int index);
        public static long GetWindowLong(IntPtr hwnd, int index) { return IntPtr.Size == 8 ? GetWindowLongPtr64(hwnd, index).ToInt64() : GetWindowLong32(hwnd, index); }
        [DllImport("user32.dll")] public static extern IntPtr GetWindow(IntPtr hwnd, uint cmd);
        [DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr hwnd, uint flags);
        [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc proc, IntPtr lParam);
        [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr parent, EnumWindowsProc proc, IntPtr lParam);
        [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(POINT pt);
        [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint attach, uint attachTo, bool doAttach);
        [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
        [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr hwnd, uint msg, IntPtr w, IntPtr l);
        [DllImport("user32.dll")] public static extern int GetSystemMetrics(int index);
        [DllImport("user32.dll")] public static extern int GetSystemMetricsForDpi(int index, uint dpi);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern short VkKeyScan(char ch);
        [DllImport("user32.dll")] public static extern uint MapVirtualKey(uint code, uint mapType);
        [DllImport("user32.dll")] public static extern uint GetDoubleClickTime();
        [DllImport("user32.dll", SetLastError = true)] public static extern IntPtr OpenInputDesktop(uint flags, bool inherit, uint access);
        [DllImport("user32.dll")] public static extern bool CloseDesktop(IntPtr desktop);
        [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)] public static extern bool GetUserObjectInformation(IntPtr obj, int index, StringBuilder info, int length, out int needed);
        [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hwnd, out RECT rect);
        [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr hwnd, int attr, out RECT value, int size);
        [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr hwnd, int attr, out int value, int size);
        [DllImport("kernel32.dll")] public static extern bool ProcessIdToSessionId(uint pid, out uint session);
        [DllImport("kernel32.dll")] public static extern uint GetCurrentProcessId();
        [DllImport("kernel32.dll", SetLastError = true)] public static extern IntPtr OpenProcess(uint access, bool inherit, uint pid);
        [DllImport("kernel32.dll")] public static extern bool CloseHandle(IntPtr handle);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] public static extern bool QueryFullProcessImageName(IntPtr process, int flags, StringBuilder name, ref int size);
        [DllImport("advapi32.dll", SetLastError = true)] public static extern bool OpenProcessToken(IntPtr process, uint access, out IntPtr token);
        [DllImport("advapi32.dll", SetLastError = true)] public static extern bool GetTokenInformation(IntPtr token, int infoClass, out int info, int length, out int returned);

        public const int SW_RESTORE = 9;
        public const int SW_HIDE = 0;
        public const int SW_SHOWNOACTIVATE = 4;
        public const uint SWP_NOACTIVATE = 0x0010;
        public const uint SWP_SHOWWINDOW = 0x0040;
        public const uint SWP_NOSIZE = 0x0001;
        public const int ULW_ALPHA = 0x00000002;
        public const uint WDA_EXCLUDEFROMCAPTURE = 0x00000011;
        public static readonly IntPtr HWND_TOPMOST = new IntPtr(-1);
        public const uint GW_OWNER = 4;
        public const uint GA_ROOT = 2;
        public const uint GA_ROOTOWNER = 3;
        public const int GWL_STYLE = -16;
        public const int GWL_EXSTYLE = -20;
        public const long WS_POPUP = 0x80000000L;
        public const long WS_DISABLED = 0x08000000L;
        public const long WS_EX_TOOLWINDOW = 0x00000080L;
        public const long WS_EX_APPWINDOW = 0x00040000L;
        public const long WS_EX_NOACTIVATE = 0x08000000L;
        public const long WS_EX_TOPMOST = 0x00000008L;
        public const uint WM_CLOSE = 0x0010;
        public const uint MONITOR_DEFAULTTONEAREST = 2;
        public const uint MONITOR_DEFAULTTOPRIMARY = 1;
        public const int DWMWA_EXTENDED_FRAME_BOUNDS = 9;
        public const int DWMWA_CLOAKED = 14;
        public const uint INPUT_MOUSE = 0;
        public const uint INPUT_KEYBOARD = 1;
        public const uint MOUSEEVENTF_MOVE = 0x0001;
        public const uint MOUSEEVENTF_LEFTDOWN = 0x0002;
        public const uint MOUSEEVENTF_LEFTUP = 0x0004;
        public const uint MOUSEEVENTF_RIGHTDOWN = 0x0008;
        public const uint MOUSEEVENTF_RIGHTUP = 0x0010;
        public const uint MOUSEEVENTF_MIDDLEDOWN = 0x0020;
        public const uint MOUSEEVENTF_MIDDLEUP = 0x0040;
        public const uint MOUSEEVENTF_WHEEL = 0x0800;
        public const uint MOUSEEVENTF_HWHEEL = 0x1000;
        public const uint MOUSEEVENTF_VIRTUALDESK = 0x4000;
        public const uint MOUSEEVENTF_ABSOLUTE = 0x8000;
        public const uint KEYEVENTF_EXTENDEDKEY = 0x0001;
        public const uint KEYEVENTF_KEYUP = 0x0002;
        public const uint KEYEVENTF_UNICODE = 0x0004;
        public const uint KEYEVENTF_SCANCODE = 0x0008;
        public const int SM_XVIRTUALSCREEN = 76;
        public const int SM_YVIRTUALSCREEN = 77;
        public const int SM_CXVIRTUALSCREEN = 78;
        public const int SM_CYVIRTUALSCREEN = 79;
        public const int SM_CYCURSOR = 14;
        public const uint PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;
        public const uint TOKEN_QUERY = 0x0008;
        public const int TokenElevation = 20;
        public const int CURSOR_SHOWING = 1;
        public const int DI_NORMAL = 3;
    }

    /** Ticks are GetTickCount milliseconds; differences are taken unchecked so a 49-day wrap is harmless. */
    internal static class Ticks
    {
        public static uint Now() { return Native.GetTickCount(); }
        public static int Since(uint earlier) { return unchecked((int)(Native.GetTickCount() - earlier)); }
        public static int Between(uint earlier, uint later) { return unchecked((int)(later - earlier)); }
        public static uint LastInput()
        {
            Native.LASTINPUTINFO info = new Native.LASTINPUTINFO();
            info.cbSize = (uint)Marshal.SizeOf(typeof(Native.LASTINPUTINFO));
            return Native.GetLastInputInfo(ref info) ? info.dwTime : 0;
        }
    }

    internal sealed class Display
    {
        public int Index; public IntPtr Handle; public string Name; public bool Primary;
        public int X; public int Y; public int Width; public int Height; public int Dpi;
        public Dictionary<string, object> ToJson()
        {
            Dictionary<string, object> json = new Dictionary<string, object>();
            json["index"] = Index; json["x"] = X; json["y"] = Y; json["width"] = Width; json["height"] = Height;
            json["primary"] = Primary; json["scale"] = Math.Round(Dpi / 96.0, 3);
            return json;
        }
    }

    internal sealed class WindowInfo
    {
        public IntPtr Handle; public string Title; public string ClassName; public uint Pid; public string Process;
        public string App; public string Path; public int X; public int Y; public int Width; public int Height;
        public bool Minimized; public bool Maximized; public bool Foreground; public bool Elevated; public bool Protected;
        public Dictionary<string, object> ToJson()
        {
            Dictionary<string, object> json = new Dictionary<string, object>();
            json["id"] = Handle.ToInt64(); json["title"] = Title; json["app"] = App; json["process"] = Process;
            json["pid"] = (long)Pid; json["x"] = X; json["y"] = Y; json["width"] = Width; json["height"] = Height;
            json["minimized"] = Minimized; json["maximized"] = Maximized; json["foreground"] = Foreground;
            if (Elevated) json["elevated"] = true;
            if (Protected) json["adcode"] = true;
            return json;
        }
    }

    /**
     * A small click-through banner at the top of the screen while an agent controls the computer,
     * so the person at it knows why things move. Screenshots leave it out where Windows can.
     */
    internal sealed class Indicator : Form
    {
        static Indicator instance;
        static Thread thread;
        static readonly ManualResetEvent ready = new ManualResetEvent(false);
        public static bool CaptureExcluded;
        public static volatile bool Showing;
        string text = "";

        Indicator()
        {
            FormBorderStyle = FormBorderStyle.None;
            ShowInTaskbar = false;
            StartPosition = FormStartPosition.Manual;
            BackColor = Color.FromArgb(17, 17, 19);
            Opacity = 0.93;
            SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint, true);
        }

        protected override bool ShowWithoutActivation { get { return true; } }

        protected override CreateParams CreateParams
        {
            get
            {
                CreateParams parameters = base.CreateParams;
                // Tool window, no activation, topmost, layered and click-through.
                parameters.ExStyle |= 0x00000080 | 0x08000000 | 0x00000008 | 0x00080000 | 0x00000020;
                return parameters;
            }
        }

        public static void Present(string message)
        {
            Ensure();
            if (instance == null) return;
            try { instance.BeginInvoke((MethodInvoker)delegate() { instance.Place(message); }); }
            catch (InvalidOperationException) { }
        }

        public static void Dismiss()
        {
            // Not gated on Showing: a show still queued on the banner thread runs first, then this.
            if (instance == null) return;
            try { instance.Invoke((MethodInvoker)delegate() { Native.ShowWindow(instance.Handle, Native.SW_HIDE); Showing = false; CursorTag.HideNow(); }); }
            catch (InvalidOperationException) { }
        }

        /** Where Windows cannot leave the banner and the cursor label out of a capture, they hide for it. */
        public static bool HideForCapture()
        {
            if (CaptureExcluded || instance == null || !(Showing || CursorTag.Showing)) return false;
            try { instance.Invoke((MethodInvoker)delegate() { Native.ShowWindow(instance.Handle, Native.SW_HIDE); CursorTag.Suspend(true); }); }
            catch (InvalidOperationException) { return false; }
            Thread.Sleep(40);
            return true;
        }

        public static void RestoreAfterCapture()
        {
            if (instance == null) return;
            try
            {
                instance.BeginInvoke((MethodInvoker)delegate()
                {
                    if (Showing) Native.ShowWindow(instance.Handle, Native.SW_SHOWNOACTIVATE);
                    CursorTag.Suspend(false);
                });
            }
            catch (InvalidOperationException) { }
        }

        static void Ensure()
        {
            if (thread != null) return;
            thread = new Thread(delegate()
            {
                try
                {
                    Indicator form = new Indicator();
                    IntPtr handle = form.Handle;
                    IntPtr tag = CursorTag.Create();
                    // Both or neither: if either can show in captures, both hide for them.
                    try { CaptureExcluded = Native.SetWindowDisplayAffinity(handle, Native.WDA_EXCLUDEFROMCAPTURE) & Native.SetWindowDisplayAffinity(tag, Native.WDA_EXCLUDEFROMCAPTURE); }
                    catch (EntryPointNotFoundException) { CaptureExcluded = false; }
                    instance = form;
                }
                finally { ready.Set(); }
                Application.Run();
            });
            thread.SetApartmentState(ApartmentState.STA);
            thread.IsBackground = true;
            thread.Start();
            ready.WaitOne(3000);
        }

        void Place(string message)
        {
            text = message;
            Screen screen = Screen.PrimaryScreen;
            IntPtr foreground = Native.GetForegroundWindow();
            if (foreground != IntPtr.Zero) screen = Screen.FromHandle(foreground);
            float scale = 1f;
            using (Graphics graphics = CreateGraphics()) scale = graphics.DpiX / 96f;
            using (Font font = new Font("Segoe UI", 13f * scale, FontStyle.Regular, GraphicsUnit.Pixel))
            using (Graphics graphics = CreateGraphics())
            {
                SizeF size = graphics.MeasureString(text, font);
                int width = (int)Math.Ceiling(size.Width + 46 * scale);
                int height = (int)Math.Ceiling(34 * scale);
                int x = screen.Bounds.X + (screen.Bounds.Width - width) / 2;
                int y = screen.Bounds.Y + (int)(10 * scale);
                Native.SetWindowPos(Handle, Native.HWND_TOPMOST, x, y, width, height, Native.SWP_NOACTIVATE | Native.SWP_SHOWWINDOW);
            }
            Showing = true;
            Invalidate();
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            float scale = e.Graphics.DpiX / 96f;
            e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
            e.Graphics.Clear(BackColor);
            using (Brush accent = new SolidBrush(Color.FromArgb(52, 199, 89)))
                e.Graphics.FillEllipse(accent, 14 * scale, (Height - 9 * scale) / 2, 9 * scale, 9 * scale);
            using (Font font = new Font("Segoe UI", 13f * scale, FontStyle.Regular, GraphicsUnit.Pixel))
            using (Brush brush = new SolidBrush(Color.FromArgb(240, 240, 242)))
            {
                SizeF size = e.Graphics.MeasureString(text, font);
                e.Graphics.DrawString(text, font, brush, 32 * scale, (Height - size.Height) / 2);
            }
        }
    }

    /**
     * "ADCode" just under the pointer while an agent has the computer, so the person at it can tell
     * whose pointer it is. It goes as soon as they use the mouse or keyboard and comes back with the
     * agent's next action. It lives on the banner's thread, is click-through and stays out of captures.
     */
    internal sealed class CursorTag : Form
    {
        const string TagText = "ADCode";
        static CursorTag instance;
        static volatile uint presentedTick;
        public static volatile bool Showing;
        readonly System.Windows.Forms.Timer timer = new System.Windows.Forms.Timer();
        bool suspended;
        float renderedScale;
        int tagWidth, tagHeight;
        Native.POINT placedAt = new Native.POINT(int.MinValue, int.MinValue);
        IntPtr dropCursor = IntPtr.Zero;
        float dropScale;
        int drop;

        CursorTag()
        {
            FormBorderStyle = FormBorderStyle.None;
            ShowInTaskbar = false;
            StartPosition = FormStartPosition.Manual;
            timer.Interval = 30;
            timer.Tick += delegate(object sender, EventArgs e) { Follow(); };
        }

        protected override bool ShowWithoutActivation { get { return true; } }

        protected override CreateParams CreateParams
        {
            get
            {
                CreateParams parameters = base.CreateParams;
                // Tool window, no activation, topmost, layered and click-through, like the banner.
                parameters.ExStyle |= 0x00000080 | 0x08000000 | 0x00000008 | 0x00080000 | 0x00000020;
                return parameters;
            }
        }

        /** On the banner's thread, whose message loop then serves both windows. */
        public static IntPtr Create()
        {
            instance = new CursorTag();
            return instance.Handle;
        }

        public static void Present()
        {
            CursorTag tag = instance;
            if (tag == null) return;
            presentedTick = Ticks.Now();
            try { tag.BeginInvoke((MethodInvoker)delegate() { tag.Start(); }); }
            catch (InvalidOperationException) { }
        }

        /** On the banner's thread. */
        public static void HideNow()
        {
            if (instance != null) instance.Stop();
        }

        /** On the banner's thread: out of the way while a capture that cannot leave it out runs. */
        public static void Suspend(bool hidden)
        {
            CursorTag tag = instance;
            if (tag == null) return;
            tag.suspended = hidden;
            if (Showing) Native.ShowWindow(tag.Handle, hidden ? Native.SW_HIDE : Native.SW_SHOWNOACTIVATE);
        }

        void Start()
        {
            suspended = false;
            timer.Start();
            Follow();
        }

        void Stop()
        {
            timer.Stop();
            Native.ShowWindow(Handle, Native.SW_HIDE);
            Showing = false;
            placedAt = new Native.POINT(int.MinValue, int.MinValue);
        }

        void Follow()
        {
            if (suspended) return;
            if (Computer.UserInputAfter(presentedTick, Ticks.LastInput())) { Stop(); return; }
            Native.CURSORINFO info = new Native.CURSORINFO();
            info.cbSize = Marshal.SizeOf(typeof(Native.CURSORINFO));
            if (!Native.GetCursorInfo(ref info)) return;
            Native.POINT at = info.ptScreenPos;
            if (Showing && at.X == placedAt.X && at.Y == placedAt.Y && info.hCursor == dropCursor) return;
            IntPtr monitor = Native.MonitorFromPoint(at, Native.MONITOR_DEFAULTTONEAREST);
            float scale = MonitorScale(monitor);
            if (scale != renderedScale) Render(scale);
            if (info.hCursor != dropCursor || scale != dropScale)
            {
                drop = Drop(info.hCursor, scale);
                dropCursor = info.hCursor;
                dropScale = scale;
            }
            placedAt = at;
            int x = at.X + (int)Math.Round(6 * scale), y = at.Y + drop;
            Native.MONITORINFOEX screen = new Native.MONITORINFOEX();
            screen.cbSize = Marshal.SizeOf(typeof(Native.MONITORINFOEX));
            if (Native.GetMonitorInfo(monitor, ref screen))
            {
                // At the right or bottom edge it moves in, or above the pointer, rather than off screen.
                if (x + tagWidth > screen.rcMonitor.Right) x = screen.rcMonitor.Right - tagWidth;
                if (y + tagHeight > screen.rcMonitor.Bottom) y = at.Y - tagHeight - (int)Math.Round(4 * scale);
                x = Math.Max(x, screen.rcMonitor.Left);
                y = Math.Max(y, screen.rcMonitor.Top);
            }
            Native.SetWindowPos(Handle, Native.HWND_TOPMOST, x, y, 0, 0, Native.SWP_NOSIZE | Native.SWP_NOACTIVATE | Native.SWP_SHOWWINDOW);
            Showing = true;
        }

        static float MonitorScale(IntPtr monitor)
        {
            try
            {
                uint dpiX, dpiY;
                if (monitor != IntPtr.Zero && Native.GetDpiForMonitor(monitor, 0, out dpiX, out dpiY) == 0 && dpiX > 0) return dpiX / 96f;
            }
            catch (EntryPointNotFoundException) { }
            catch (DllNotFoundException) { }
            return 1f;
        }

        /**
         * How far below the hot spot the label goes: just past the pointer's lowest painted row, so
         * arrows, hands, text beams, custom and enlarged pointers all stay clear. Found once per shape.
         */
        static int Drop(IntPtr cursor, float scale)
        {
            int gap = (int)Math.Round(4 * scale), fallback = (int)Math.Round(26 * scale);
            Native.ICONINFO icon;
            if (cursor == IntPtr.Zero || !Native.GetIconInfo(cursor, out icon)) return fallback;
            int width = 0, height = 0;
            try
            {
                Native.BITMAP picture;
                bool color = icon.hbmColor != IntPtr.Zero;
                if (Native.GetObject(color ? icon.hbmColor : icon.hbmMask, Marshal.SizeOf(typeof(Native.BITMAP)), out picture) != 0)
                {
                    width = picture.bmWidth;
                    // A black-and-white pointer stacks its two masks in one bitmap of twice the height.
                    height = color ? picture.bmHeight : picture.bmHeight / 2;
                }
            }
            finally
            {
                if (icon.hbmMask != IntPtr.Zero) Native.DeleteObject(icon.hbmMask);
                if (icon.hbmColor != IntPtr.Zero) Native.DeleteObject(icon.hbmColor);
            }
            if (width <= 0 || height <= 0) return fallback;
            // Windows draws pointers at a set size per display scale (32 px up to 125%, 48 at 150%), which
            // can be larger than the picture it hands out.
            float stretch = 1f;
            try
            {
                int shown = Native.GetSystemMetricsForDpi(Native.SM_CYCURSOR, (uint)Math.Round(96 * scale));
                if (shown > height) stretch = shown / (float)height;
            }
            catch (EntryPointNotFoundException) { }
            using (Bitmap canvas = new Bitmap(width, height, PixelFormat.Format24bppRgb))
            {
                Color key = Color.FromArgb(0, 200, 0);
                using (Graphics graphics = Graphics.FromImage(canvas))
                {
                    graphics.Clear(key);
                    IntPtr hdc = graphics.GetHdc();
                    try { Native.DrawIconEx(hdc, 0, 0, cursor, 0, 0, 0, IntPtr.Zero, Native.DI_NORMAL); }
                    finally { graphics.ReleaseHdc(hdc); }
                }
                for (int y = height - 1; y >= 0; y--)
                    for (int x = 0; x < width; x++)
                    {
                        Color pixel = canvas.GetPixel(x, y);
                        if (pixel.R != key.R || pixel.G != key.G || pixel.B != key.B) return Math.Max(gap, (int)Math.Round((y - icon.yHotspot + 1) * stretch) + gap);
                    }
            }
            return gap;
        }

        /** Per-pixel alpha, so the pill's round ends blend into whatever is under them. */
        void Render(float scale)
        {
            renderedScale = scale;
            using (Bitmap picture = Draw(scale))
            {
                tagWidth = picture.Width;
                tagHeight = picture.Height;
                IntPtr memory = Native.CreateCompatibleDC(IntPtr.Zero);
                IntPtr pixels = picture.GetHbitmap(Color.FromArgb(0));
                IntPtr previous = Native.SelectObject(memory, pixels);
                try
                {
                    Native.SIZE size = new Native.SIZE(tagWidth, tagHeight);
                    Native.POINT origin = new Native.POINT(0, 0);
                    Native.BLENDFUNCTION blend = new Native.BLENDFUNCTION();
                    blend.SourceConstantAlpha = 255;
                    blend.AlphaFormat = 1;
                    Native.UpdateLayeredWindow(Handle, IntPtr.Zero, IntPtr.Zero, ref size, memory, ref origin, 0, ref blend, Native.ULW_ALPHA);
                }
                finally
                {
                    Native.SelectObject(memory, previous);
                    Native.DeleteObject(pixels);
                    Native.DeleteDC(memory);
                }
            }
        }

        /** A dark pill with the banner's green dot, so the two read as one thing. */
        internal static Bitmap Draw(float scale)
        {
            using (Font font = new Font("Segoe UI Semibold", 12f * scale, FontStyle.Regular, GraphicsUnit.Pixel))
            {
                SizeF measured;
                using (Bitmap probe = new Bitmap(1, 1))
                using (Graphics graphics = Graphics.FromImage(probe))
                    measured = graphics.MeasureString(TagText, font, PointF.Empty, StringFormat.GenericTypographic);
                float dot = 7 * scale, inset = 9 * scale, gap = 6 * scale, edge = Math.Max(1f, scale);
                int height = (int)Math.Round(22 * scale);
                int width = (int)Math.Ceiling(inset + dot + gap + measured.Width + 11 * scale);
                Bitmap picture = new Bitmap(width, height, PixelFormat.Format32bppArgb);
                using (Graphics graphics = Graphics.FromImage(picture))
                {
                    graphics.SmoothingMode = SmoothingMode.AntiAlias;
                    graphics.TextRenderingHint = System.Drawing.Text.TextRenderingHint.AntiAliasGridFit;
                    graphics.Clear(Color.Transparent);
                    using (GraphicsPath pill = Pill(new RectangleF(edge / 2, edge / 2, width - edge, height - edge)))
                    using (Brush fill = new SolidBrush(Color.FromArgb(240, 17, 17, 19)))
                    using (Pen outline = new Pen(Color.FromArgb(90, 255, 255, 255), edge))
                    {
                        graphics.FillPath(fill, pill);
                        graphics.DrawPath(outline, pill);
                    }
                    using (Brush green = new SolidBrush(Color.FromArgb(52, 199, 89)))
                        graphics.FillEllipse(green, inset, (height - dot) / 2, dot, dot);
                    using (Brush ink = new SolidBrush(Color.FromArgb(244, 244, 246)))
                        graphics.DrawString(TagText, font, ink, inset + dot + gap, (height - measured.Height) / 2, StringFormat.GenericTypographic);
                }
                return picture;
            }
        }

        static GraphicsPath Pill(RectangleF box)
        {
            GraphicsPath path = new GraphicsPath();
            path.AddArc(box.X, box.Y, box.Height, box.Height, 90, 180);
            path.AddArc(box.Right - box.Height, box.Y, box.Height, box.Height, 270, 180);
            path.CloseFigure();
            return path;
        }
    }

    internal sealed class Snapshot
    {
        public IntPtr Window;
        public readonly Dictionary<string, AutomationElement> Refs = new Dictionary<string, AutomationElement>();
        public readonly Dictionary<string, string> Labels = new Dictionary<string, string>();
    }

    public static class Host
    {
        static readonly JavaScriptSerializer Json = CreateSerializer();
        static TextWriter output;

        static JavaScriptSerializer CreateSerializer()
        {
            JavaScriptSerializer serializer = new JavaScriptSerializer();
            serializer.MaxJsonLength = int.MaxValue;
            serializer.RecursionLimit = 256;
            return serializer;
        }

        public static void Run()
        {
            Computer.InitDpi();
            TextReader input = new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false));
            output = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false));
            Write(Reply(null, true, Computer.Hello(), null, null));
            string line;
            while ((line = input.ReadLine()) != null)
            {
                if (line.Trim().Length == 0) continue;
                object id = null;
                Dictionary<string, object> answer;
                try
                {
                    Dictionary<string, object> request = Json.Deserialize<Dictionary<string, object>>(line);
                    if (request == null) throw new ComputerException("bad_request", "Empty request.");
                    request.TryGetValue("id", out id);
                    object op;
                    request.TryGetValue("op", out op);
                    object args;
                    request.TryGetValue("args", out args);
                    if (Convert.ToString(op, CultureInfo.InvariantCulture) == "exit") break;
                    object result = Computer.Dispatch(Convert.ToString(op, CultureInfo.InvariantCulture), new Args(args as Dictionary<string, object>));
                    answer = Reply(id, true, result, null, null);
                }
                catch (ComputerException error)
                {
                    answer = Reply(id, false, null, error.Code, error.Message);
                }
                catch (ElementNotAvailableException)
                {
                    answer = Reply(id, false, null, "stale_ref", "That element is gone. Take a new snapshot.");
                }
                catch (Exception error)
                {
                    answer = Reply(id, false, null, "helper_error", error.GetType().Name + ": " + error.Message);
                }
                Write(answer);
            }
        }

        static Dictionary<string, object> Reply(object id, bool ok, object result, string code, string message)
        {
            Dictionary<string, object> reply = new Dictionary<string, object>();
            reply["id"] = id; reply["ok"] = ok;
            if (ok) reply["result"] = result; else { reply["code"] = code; reply["message"] = message; }
            return reply;
        }

        static void Write(Dictionary<string, object> value)
        {
            output.Write(Json.Serialize(value));
            output.Write('\n');
            output.Flush();
        }
    }

    internal static class Computer
    {
        const string Version = "1";
        static string dpiMode = "unaware";
        // Written by the request thread, read by the cursor label's thread too.
        static volatile uint injectedTick;
        static uint acknowledgedTick;
        static readonly HashSet<uint> protectedPids = new HashSet<uint>();
        static readonly HashSet<string> protectedPaths = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        static readonly Dictionary<string, Snapshot> snapshots = new Dictionary<string, Snapshot>();
        static readonly List<string> snapshotOrder = new List<string>();
        static readonly Dictionary<uint, string> pathByPid = new Dictionary<uint, string>();
        static readonly Dictionary<string, string> appByPath = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);

        // ---------------------------------------------------------------- setup

        public static void InitDpi()
        {
            try { if (Native.SetProcessDpiAwarenessContext(new IntPtr(-4))) { dpiMode = "per-monitor-v2"; return; } }
            catch (EntryPointNotFoundException) { }
            EnsureThreadDpi();
            if (dpiMode == "unaware")
            {
                try { if (Native.SetProcessDPIAware()) dpiMode = "system"; } catch (EntryPointNotFoundException) { }
            }
        }

        /** Worker threads do not inherit a thread-level awareness, so each sets its own. */
        static void EnsureThreadDpi()
        {
            if (dpiMode == "per-monitor-v2") return;
            try { if (Native.SetThreadDpiAwarenessContext(new IntPtr(-4)) != IntPtr.Zero) dpiMode = "thread-per-monitor-v2"; }
            catch (EntryPointNotFoundException) { }
        }

        public static object Dispatch(string op, Args a)
        {
            switch (op)
            {
                case "hello": return Hello();
                case "configure": return Configure(a);
                case "state": return State(a);
                case "displays": return DisplaysJson();
                case "screenshot": return Screenshot(a);
                case "windows": return Windows(a);
                case "focus": return Focus(a);
                case "close": return CloseWindow(a);
                case "launch": return Launch(a);
                case "apps": return StartApps(a);
                case "tree": return Tree(a);
                case "act": return Act(a);
                case "indicator": return ShowIndicator(a);
                case "release": return Release();
                case "describe": return DescribeWindow(a);
                default: throw new ComputerException("bad_request", "Unknown operation " + op + ".");
            }
        }

        public static Dictionary<string, object> Hello()
        {
            Dictionary<string, object> json = new Dictionary<string, object>();
            uint session;
            Native.ProcessIdToSessionId(Native.GetCurrentProcessId(), out session);
            json["version"] = Version;
            json["pid"] = (long)Native.GetCurrentProcessId();
            json["dpi"] = dpiMode;
            json["session"] = (long)session;
            json["interactive"] = Environment.UserInteractive && session != 0;
            json["elevated"] = IsElevated(Native.GetCurrentProcessId());
            json["os"] = Environment.OSVersion.Version.ToString();
            return json;
        }

        static object Configure(Args a)
        {
            protectedPids.Clear();
            foreach (int pid in a.Ints("protectedPids")) if (pid > 0) protectedPids.Add((uint)pid);
            // The helper's own banner is never a target either.
            protectedPids.Add(Native.GetCurrentProcessId());
            protectedPaths.Clear();
            foreach (string path in a.Strs("protectedPaths")) if (path.Length > 0) protectedPaths.Add(Path.GetFullPath(path));
            return new Dictionary<string, object> { { "protectedPids", protectedPids.Count }, { "protectedPaths", protectedPaths.Count } };
        }

        // ---------------------------------------------------------------- desktop state

        static string InputDesktopName()
        {
            IntPtr desktop = Native.OpenInputDesktop(0, false, 0x0001);
            if (desktop == IntPtr.Zero) return null;
            try
            {
                StringBuilder name = new StringBuilder(256);
                int needed;
                return Native.GetUserObjectInformation(desktop, 2, name, name.Capacity * 2, out needed) ? name.ToString() : null;
            }
            finally { Native.CloseDesktop(desktop); }
        }

        static void RequireUsableDesktop()
        {
            uint session;
            if (Native.ProcessIdToSessionId(Native.GetCurrentProcessId(), out session) && session == 0)
                throw new ComputerException("no_interactive_desktop", "ADCode runs as a background service here, which has no screen to see or control. Run the ADCode app on the desktop to use the computer.");
            string desktop = InputDesktopName();
            if (desktop == null || !string.Equals(desktop, "Default", StringComparison.OrdinalIgnoreCase))
                throw new ComputerException("desktop_locked", "The computer is locked or showing a secure prompt (sign-in or administrator approval). Ask the user to unlock it or answer the prompt.");
        }

        static object State(Args a)
        {
            Dictionary<string, object> json = new Dictionary<string, object>();
            string desktop = InputDesktopName();
            json["locked"] = desktop == null || !string.Equals(desktop, "Default", StringComparison.OrdinalIgnoreCase);
            uint lastInput = Ticks.LastInput();
            json["idleMs"] = Math.Max(0, Ticks.Since(lastInput));
            json["userInputSinceAgent"] = injectedTick != 0 && Ticks.Between(injectedTick, lastInput) > 250;
            Native.POINT cursor;
            if (Native.GetCursorPos(out cursor)) json["cursor"] = Point(cursor.X, cursor.Y);
            IntPtr foreground = Native.GetForegroundWindow();
            WindowInfo info = foreground == IntPtr.Zero ? null : Describe(foreground);
            json["foreground"] = info == null ? null : info.ToJson();
            return json;
        }

        /** After a helper was stopped mid-action: lets go of modifier keys and mouse buttons it may have left down. */
        static object Release()
        {
            List<Native.INPUT> inputs = new List<Native.INPUT>();
            foreach (ushort vk in new ushort[] { 0x10, 0x11, 0x12, 0x5B, 0x5C })
                if ((Native.GetAsyncKeyState(vk) & 0x8000) != 0) inputs.Add(KeyInput(vk, true));
            if ((Native.GetAsyncKeyState(0x01) & 0x8000) != 0) inputs.Add(MouseInput(Native.MOUSEEVENTF_LEFTUP, 0, 0, 0));
            if ((Native.GetAsyncKeyState(0x02) & 0x8000) != 0) inputs.Add(MouseInput(Native.MOUSEEVENTF_RIGHTUP, 0, 0, 0));
            if ((Native.GetAsyncKeyState(0x04) & 0x8000) != 0) inputs.Add(MouseInput(Native.MOUSEEVENTF_MIDDLEUP, 0, 0, 0));
            if (inputs.Count > 0) Inject(inputs.ToArray());
            return new Dictionary<string, object> { { "released", inputs.Count } };
        }

        static object ShowIndicator(Args a)
        {
            if (a.Bool("visible", false))
            {
                string text = a.Text("text");
                Indicator.Present(string.IsNullOrEmpty(text) ? "ADCode is using this computer" : text);
                // Not under a pointer the person is moving right now: it would name the wrong hand.
                if (!UserBusy(Ticks.LastInput())) CursorTag.Present();
            }
            else Indicator.Dismiss();
            return new Dictionary<string, object> { { "visible", Indicator.Showing }, { "captureExcluded", Indicator.CaptureExcluded } };
        }

        static Dictionary<string, object> Point(int x, int y)
        {
            return new Dictionary<string, object> { { "x", x }, { "y", y } };
        }

        // ---------------------------------------------------------------- displays and screenshots

        static List<Display> Displays()
        {
            List<Display> found = new List<Display>();
            Native.EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, delegate(IntPtr monitor, IntPtr hdc, ref Native.RECT rect, IntPtr data)
            {
                Native.MONITORINFOEX info = new Native.MONITORINFOEX();
                info.cbSize = Marshal.SizeOf(typeof(Native.MONITORINFOEX));
                if (!Native.GetMonitorInfo(monitor, ref info)) return true;
                uint dpiX = 96, dpiY = 96;
                try { if (Native.GetDpiForMonitor(monitor, 0, out dpiX, out dpiY) != 0) dpiX = 96; }
                catch (DllNotFoundException) { }
                catch (EntryPointNotFoundException) { }
                Display display = new Display();
                display.Handle = monitor; display.Name = info.szDevice; display.Primary = (info.dwFlags & 1) != 0;
                display.X = info.rcMonitor.Left; display.Y = info.rcMonitor.Top;
                display.Width = info.rcMonitor.Right - info.rcMonitor.Left; display.Height = info.rcMonitor.Bottom - info.rcMonitor.Top;
                display.Dpi = (int)dpiX;
                found.Add(display);
                return true;
            }, IntPtr.Zero);
            found.Sort(delegate(Display left, Display right)
            {
                if (left.Primary != right.Primary) return left.Primary ? -1 : 1;
                return left.X != right.X ? left.X.CompareTo(right.X) : left.Y.CompareTo(right.Y);
            });
            for (int i = 0; i < found.Count; i++) found[i].Index = i;
            return found;
        }

        static object DisplaysJson()
        {
            List<object> list = new List<object>();
            foreach (Display display in Displays()) list.Add(display.ToJson());
            return new Dictionary<string, object> { { "displays", list } };
        }

        static Display DisplayFor(int index, IntPtr window)
        {
            List<Display> displays = Displays();
            if (displays.Count == 0) throw new ComputerException("capture_failed", "No display is attached.");
            if (index >= 0)
            {
                if (index >= displays.Count) throw new ComputerException("bad_request", "There is no display " + index + "; there are " + displays.Count + ".");
                return displays[index];
            }
            IntPtr monitor = window == IntPtr.Zero ? IntPtr.Zero : Native.MonitorFromWindow(window, Native.MONITOR_DEFAULTTONEAREST);
            foreach (Display display in displays) if (display.Handle == monitor) return display;
            return displays[0];
        }

        static object Screenshot(Args a)
        {
            RequireUsableDesktop();
            IntPtr foreground = Native.GetForegroundWindow();
            Display display = DisplayFor(a.Int("display", -1), foreground);
            int x = display.X, y = display.Y, width = display.Width, height = display.Height;
            if (a.Has("regionWidth"))
            {
                x = a.Int("regionX", x); y = a.Int("regionY", y);
                width = a.Int("regionWidth", width); height = a.Int("regionHeight", height);
                if (width < 1 || height < 1) throw new ComputerException("bad_request", "The region is empty.");
            }
            int maxWidth = Math.Max(16, a.Int("maxWidth", 1280));
            int maxHeight = Math.Max(16, a.Int("maxHeight", 800));
            string format = a.Str("format", "png");
            double scale = Math.Min(1.0, Math.Min(maxWidth / (double)width, maxHeight / (double)height));
            int outWidth = Math.Max(1, (int)Math.Round(width * scale));
            int outHeight = Math.Max(1, (int)Math.Round(height * scale));
            byte[] bytes;
            using (Bitmap capture = new Bitmap(width, height, PixelFormat.Format24bppRgb))
            {
                using (Graphics graphics = Graphics.FromImage(capture))
                {
                    bool hidden = Indicator.HideForCapture();
                    try { graphics.CopyFromScreen(x, y, 0, 0, new Size(width, height), CopyPixelOperation.SourceCopy); }
                    catch (Win32Exception error) { throw new ComputerException("capture_failed", "Windows refused the screen capture: " + error.Message); }
                    finally { if (hidden) Indicator.RestoreAfterCapture(); }
                    if (a.Bool("cursor", true)) DrawCursor(graphics, x, y);
                }
                Bitmap result = capture;
                Bitmap scaled = null;
                try
                {
                    if (outWidth != width || outHeight != height)
                    {
                        scaled = new Bitmap(outWidth, outHeight, PixelFormat.Format24bppRgb);
                        using (Graphics graphics = Graphics.FromImage(scaled))
                        {
                            graphics.InterpolationMode = InterpolationMode.HighQualityBicubic;
                            graphics.PixelOffsetMode = PixelOffsetMode.HighQuality;
                            graphics.SmoothingMode = SmoothingMode.HighQuality;
                            graphics.DrawImage(capture, new Rectangle(0, 0, outWidth, outHeight), new Rectangle(0, 0, width, height), GraphicsUnit.Pixel);
                        }
                        result = scaled;
                    }
                    bytes = Encode(result, format, a.Int("quality", 80));
                }
                finally { if (scaled != null) scaled.Dispose(); }
            }
            if (a.Bool("acknowledge", true)) acknowledgedTick = Ticks.Now();
            Dictionary<string, object> json = new Dictionary<string, object>();
            json["mimeType"] = format == "jpeg" ? "image/jpeg" : "image/png";
            json["data"] = Convert.ToBase64String(bytes);
            json["width"] = outWidth; json["height"] = outHeight;
            json["x"] = x; json["y"] = y; json["sourceWidth"] = width; json["sourceHeight"] = height;
            json["display"] = display.ToJson();
            Native.POINT cursor;
            if (Native.GetCursorPos(out cursor)) json["cursor"] = Point(cursor.X, cursor.Y);
            return json;
        }

        static byte[] Encode(Bitmap image, string format, int quality)
        {
            using (MemoryStream stream = new MemoryStream())
            {
                if (format == "jpeg")
                {
                    ImageCodecInfo codec = null;
                    foreach (ImageCodecInfo candidate in ImageCodecInfo.GetImageEncoders()) if (candidate.MimeType == "image/jpeg") codec = candidate;
                    EncoderParameters parameters = new EncoderParameters(1);
                    parameters.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, (long)Math.Max(30, Math.Min(95, quality)));
                    image.Save(stream, codec, parameters);
                }
                else image.Save(stream, ImageFormat.Png);
                return stream.ToArray();
            }
        }

        static void DrawCursor(Graphics graphics, int originX, int originY)
        {
            Native.CURSORINFO info = new Native.CURSORINFO();
            info.cbSize = Marshal.SizeOf(typeof(Native.CURSORINFO));
            if (!Native.GetCursorInfo(ref info) || (info.flags & Native.CURSOR_SHOWING) == 0 || info.hCursor == IntPtr.Zero) return;
            Native.ICONINFO icon;
            int hotX = 0, hotY = 0;
            if (Native.GetIconInfo(info.hCursor, out icon))
            {
                hotX = icon.xHotspot; hotY = icon.yHotspot;
                if (icon.hbmMask != IntPtr.Zero) Native.DeleteObject(icon.hbmMask);
                if (icon.hbmColor != IntPtr.Zero) Native.DeleteObject(icon.hbmColor);
            }
            IntPtr hdc = graphics.GetHdc();
            try { Native.DrawIconEx(hdc, info.ptScreenPos.X - originX - hotX, info.ptScreenPos.Y - originY - hotY, info.hCursor, 0, 0, 0, IntPtr.Zero, Native.DI_NORMAL); }
            finally { graphics.ReleaseHdc(hdc); }
        }

        // ---------------------------------------------------------------- windows

        static string WindowText(IntPtr hwnd)
        {
            int length = Native.GetWindowTextLength(hwnd);
            if (length <= 0) return "";
            StringBuilder text = new StringBuilder(length + 1);
            Native.GetWindowText(hwnd, text, text.Capacity);
            return text.ToString();
        }

        static string ClassOf(IntPtr hwnd)
        {
            StringBuilder name = new StringBuilder(256);
            Native.GetClassName(hwnd, name, name.Capacity);
            return name.ToString();
        }

        static string ProcessPath(uint pid)
        {
            string cached;
            if (pathByPid.TryGetValue(pid, out cached)) return cached;
            string path = null;
            IntPtr process = Native.OpenProcess(Native.PROCESS_QUERY_LIMITED_INFORMATION, false, pid);
            if (process != IntPtr.Zero)
            {
                try
                {
                    StringBuilder name = new StringBuilder(1024);
                    int size = name.Capacity;
                    if (Native.QueryFullProcessImageName(process, 0, name, ref size)) path = name.ToString();
                }
                finally { Native.CloseHandle(process); }
            }
            if (pathByPid.Count > 512) pathByPid.Clear();
            pathByPid[pid] = path;
            return path;
        }

        static string FriendlyName(string path, string fallback)
        {
            if (path == null) return fallback;
            string cached;
            if (appByPath.TryGetValue(path, out cached)) return cached;
            string name = fallback;
            try
            {
                string description = FileVersionInfo.GetVersionInfo(path).FileDescription;
                if (!string.IsNullOrEmpty(description) && description.Trim().Length > 0) name = description.Trim();
            }
            catch (Exception) { }
            appByPath[path] = name;
            return name;
        }

        static bool IsElevated(uint pid)
        {
            IntPtr process = Native.OpenProcess(Native.PROCESS_QUERY_LIMITED_INFORMATION, false, pid);
            if (process == IntPtr.Zero) return false;
            try
            {
                IntPtr token;
                if (!Native.OpenProcessToken(process, Native.TOKEN_QUERY, out token)) return false;
                try
                {
                    int elevated, returned;
                    return Native.GetTokenInformation(token, Native.TokenElevation, out elevated, 4, out returned) && elevated != 0;
                }
                finally { Native.CloseHandle(token); }
            }
            finally { Native.CloseHandle(process); }
        }

        /** A Store app's frame window belongs to ApplicationFrameHost; its content window names the app. */
        static uint ContentPid(IntPtr hwnd, uint pid, string className)
        {
            if (className != "ApplicationFrameWindow") return pid;
            uint found = pid;
            Native.EnumChildWindows(hwnd, delegate(IntPtr child, IntPtr data)
            {
                if (ClassOf(child) != "Windows.UI.Core.CoreWindow") return true;
                uint childPid;
                Native.GetWindowThreadProcessId(child, out childPid);
                if (childPid != 0 && childPid != pid) { found = childPid; return false; }
                return true;
            }, IntPtr.Zero);
            return found;
        }

        static WindowInfo Describe(IntPtr hwnd)
        {
            if (hwnd == IntPtr.Zero || !Native.IsWindow(hwnd)) return null;
            WindowInfo info = new WindowInfo();
            info.Handle = hwnd;
            info.Title = WindowText(hwnd);
            info.ClassName = ClassOf(hwnd);
            uint pid;
            Native.GetWindowThreadProcessId(hwnd, out pid);
            uint contentPid = ContentPid(hwnd, pid, info.ClassName);
            info.Pid = contentPid;
            info.Path = ProcessPath(contentPid);
            info.Process = info.Path == null ? "" : Path.GetFileNameWithoutExtension(info.Path);
            info.App = FriendlyName(info.Path, info.Process);
            Native.RECT rect;
            if (Native.DwmGetWindowAttribute(hwnd, Native.DWMWA_EXTENDED_FRAME_BOUNDS, out rect, Marshal.SizeOf(typeof(Native.RECT))) != 0)
                Native.GetWindowRect(hwnd, out rect);
            info.X = rect.Left; info.Y = rect.Top; info.Width = rect.Right - rect.Left; info.Height = rect.Bottom - rect.Top;
            info.Minimized = Native.IsIconic(hwnd);
            info.Maximized = Native.IsZoomed(hwnd);
            info.Foreground = Native.GetForegroundWindow() == hwnd;
            info.Elevated = IsElevated(contentPid);
            info.Protected = IsProtected(pid) || IsProtected(contentPid);
            return info;
        }

        static bool IsProtected(uint pid)
        {
            if (protectedPids.Contains(pid)) return true;
            if (protectedPaths.Count == 0) return false;
            string path = ProcessPath(pid);
            return path != null && protectedPaths.Contains(path);
        }

        static bool IsCloaked(IntPtr hwnd)
        {
            int cloaked;
            return Native.DwmGetWindowAttribute(hwnd, Native.DWMWA_CLOAKED, out cloaked, 4) == 0 && cloaked != 0;
        }

        /** Windows a person would see in Alt+Tab, front to back. */
        static List<IntPtr> TopWindows()
        {
            List<IntPtr> found = new List<IntPtr>();
            Native.EnumWindows(delegate(IntPtr hwnd, IntPtr data)
            {
                if (!Native.IsWindowVisible(hwnd) || IsCloaked(hwnd)) return true;
                long exStyle = Native.GetWindowLong(hwnd, Native.GWL_EXSTYLE);
                bool appWindow = (exStyle & Native.WS_EX_APPWINDOW) != 0;
                if (!appWindow && (exStyle & Native.WS_EX_TOOLWINDOW) != 0) return true;
                if (!appWindow && Native.GetWindow(hwnd, Native.GW_OWNER) != IntPtr.Zero) return true;
                if (Native.GetWindowTextLength(hwnd) == 0) return true;
                string className = ClassOf(hwnd);
                if (className == "Progman" || className == "WorkerW" || className == "Shell_TrayWnd") return true;
                found.Add(hwnd);
                return true;
            }, IntPtr.Zero);
            return found;
        }

        static object Windows(Args a)
        {
            List<object> list = new List<object>();
            int limit = Math.Max(1, a.Int("limit", 40));
            foreach (IntPtr hwnd in TopWindows())
            {
                WindowInfo info = Describe(hwnd);
                if (info == null) continue;
                list.Add(info.ToJson());
                if (list.Count >= limit) break;
            }
            return new Dictionary<string, object> { { "windows", list } };
        }

        static IntPtr WindowArg(Args a, string key, bool foregroundByDefault)
        {
            if (!a.Has(key))
            {
                if (!foregroundByDefault) throw new ComputerException("bad_request", key + " is required.");
                IntPtr foreground = Native.GetForegroundWindow();
                if (foreground == IntPtr.Zero) throw new ComputerException("window_not_found", "No window is in front. Open or focus one first.");
                return Native.GetAncestor(foreground, Native.GA_ROOT);
            }
            IntPtr hwnd = new IntPtr(a.Long(key, 0));
            if (!Native.IsWindow(hwnd)) throw new ComputerException("window_not_found", "That window is closed. List windows again.");
            return hwnd;
        }

        static void RefuseProtected(WindowInfo info)
        {
            if (info != null && info.Protected)
                throw new ComputerException("own_window", "That is ADCode's own window. Agents may not click or type in ADCode; open or focus another app.");
        }

        static void RefuseElevated(WindowInfo info)
        {
            if (info != null && info.Elevated && !IsElevated(Native.GetCurrentProcessId()))
                throw new ComputerException("elevated_window", info.App + " runs as administrator, so Windows blocks input from ADCode. Ask the user to do this step, or to run ADCode as administrator.");
        }

        static object DescribeWindow(Args a)
        {
            WindowInfo info = Describe(WindowArg(a, "window", true));
            if (info == null) throw new ComputerException("window_not_found", "That window is closed. List windows again.");
            return new Dictionary<string, object> { { "window", info.ToJson() } };
        }

        static object Focus(Args a)
        {
            RequireUsableDesktop();
            IntPtr hwnd = WindowArg(a, "window", false);
            WindowInfo info = Describe(hwnd);
            RefuseProtected(info);
            BringToFront(hwnd);
            return new Dictionary<string, object> { { "window", Describe(hwnd).ToJson() } };
        }

        static void BringToFront(IntPtr hwnd)
        {
            if (Native.IsIconic(hwnd)) Native.ShowWindow(hwnd, Native.SW_RESTORE);
            if (Native.GetForegroundWindow() == hwnd) return;
            IntPtr foreground = Native.GetForegroundWindow();
            uint ignored;
            uint foregroundThread = foreground == IntPtr.Zero ? 0 : Native.GetWindowThreadProcessId(foreground, out ignored);
            uint current = Native.GetCurrentThreadId();
            bool attached = foregroundThread != 0 && foregroundThread != current && Native.AttachThreadInput(current, foregroundThread, true);
            try
            {
                Native.BringWindowToTop(hwnd);
                Native.SetForegroundWindow(hwnd);
            }
            finally { if (attached) Native.AttachThreadInput(current, foregroundThread, false); }
            if (WaitForeground(hwnd, 300)) return;
            // Windows lets the process that sent the last input change the foreground window;
            // a mouse move of zero pixels makes that this process without changing anything.
            Native.INPUT[] nudge = new Native.INPUT[1];
            nudge[0].type = Native.INPUT_MOUSE;
            nudge[0].U.mi.dwFlags = Native.MOUSEEVENTF_MOVE;
            Inject(nudge);
            Native.SetForegroundWindow(hwnd);
            if (!WaitForeground(hwnd, 500))
                throw new ComputerException("focus_failed", "Windows would not bring that window to the front. Click it instead.");
        }

        static bool WaitForeground(IntPtr hwnd, int ms)
        {
            uint start = Ticks.Now();
            while (Ticks.Since(start) < ms)
            {
                if (Native.GetAncestor(Native.GetForegroundWindow(), Native.GA_ROOT) == hwnd) return true;
                Thread.Sleep(20);
            }
            return Native.GetAncestor(Native.GetForegroundWindow(), Native.GA_ROOT) == hwnd;
        }

        static object CloseWindow(Args a)
        {
            IntPtr hwnd = WindowArg(a, "window", false);
            RefuseProtected(Describe(hwnd));
            Native.PostMessage(hwnd, Native.WM_CLOSE, IntPtr.Zero, IntPtr.Zero);
            Thread.Sleep(300);
            bool open = Native.IsWindow(hwnd) && Native.IsWindowVisible(hwnd);
            Dictionary<string, object> json = new Dictionary<string, object>();
            json["closed"] = !open;
            if (open) json["note"] = "The window is still open; it may be asking to save. Take a snapshot.";
            return json;
        }

        // ---------------------------------------------------------------- apps

        sealed class AppEntry { public string Name; public string Id; }

        static List<AppEntry> AppsFolder()
        {
            List<AppEntry> apps = new List<AppEntry>();
            Exception failure = null;
            Thread thread = new Thread(delegate()
            {
                try
                {
                    Type type = Type.GetTypeFromProgID("Shell.Application");
                    dynamic shell = Activator.CreateInstance(type);
                    dynamic folder = shell.NameSpace("shell:AppsFolder");
                    foreach (dynamic item in folder.Items())
                    {
                        AppEntry entry = new AppEntry();
                        entry.Name = (string)item.Name;
                        entry.Id = (string)item.Path;
                        if (!string.IsNullOrEmpty(entry.Name) && !string.IsNullOrEmpty(entry.Id)) apps.Add(entry);
                    }
                }
                catch (Exception error) { failure = error; }
            });
            thread.SetApartmentState(ApartmentState.STA);
            thread.IsBackground = true;
            thread.Start();
            if (!thread.Join(8000)) throw new ComputerException("timeout", "Listing installed apps took too long.");
            if (failure != null) throw new ComputerException("launch_failed", "Could not list installed apps: " + failure.Message);
            return apps;
        }

        static List<AppEntry> MatchApps(List<AppEntry> apps, string query)
        {
            List<AppEntry> exact = new List<AppEntry>(), prefix = new List<AppEntry>(), contains = new List<AppEntry>();
            foreach (AppEntry app in apps)
            {
                if (string.Equals(app.Name, query, StringComparison.OrdinalIgnoreCase)) exact.Add(app);
                else if (app.Name.StartsWith(query, StringComparison.OrdinalIgnoreCase)) prefix.Add(app);
                else if (app.Name.IndexOf(query, StringComparison.OrdinalIgnoreCase) >= 0) contains.Add(app);
            }
            List<AppEntry> all = new List<AppEntry>(exact);
            all.AddRange(prefix);
            all.AddRange(contains);
            return all;
        }

        static object StartApps(Args a)
        {
            string query = a.Str("query", "").Trim();
            int limit = Math.Max(1, a.Int("limit", 30));
            List<AppEntry> apps = AppsFolder();
            List<AppEntry> matches = query.Length == 0 ? apps : MatchApps(apps, query);
            if (query.Length == 0) matches.Sort(delegate(AppEntry l, AppEntry r) { return string.Compare(l.Name, r.Name, StringComparison.OrdinalIgnoreCase); });
            List<object> list = new List<object>();
            foreach (AppEntry app in matches)
            {
                list.Add(app.Name);
                if (list.Count >= limit) break;
            }
            return new Dictionary<string, object> { { "apps", list }, { "total", matches.Count } };
        }

        static bool LooksLikePathOrUri(string target)
        {
            return target.IndexOf('\\') >= 0 || target.IndexOf('/') >= 0 || target.IndexOf(':') > 1 || Path.HasExtension(target);
        }

        static object Launch(Args a)
        {
            RequireUsableDesktop();
            string target = a.Str("target", "").Trim();
            if (target.Length == 0) throw new ComputerException("bad_request", "Name the app, file or address to open.");
            string arguments = a.Str("arguments", null);
            HashSet<IntPtr> before = new HashSet<IntPtr>(TopWindows());
            IntPtr foregroundBefore = Native.GetForegroundWindow();
            string via;
            List<AppEntry> matches = LooksLikePathOrUri(target) ? new List<AppEntry>() : MatchApps(AppsFolder(), target);
            try
            {
                if (matches.Count > 0)
                {
                    via = "start-menu";
                    ProcessStartInfo start = new ProcessStartInfo("explorer.exe", "shell:AppsFolder\\" + matches[0].Id);
                    start.UseShellExecute = true;
                    Process.Start(start);
                    if (!string.IsNullOrEmpty(arguments)) via = "start-menu (arguments ignored)";
                }
                else
                {
                    via = "shell";
                    ProcessStartInfo start = new ProcessStartInfo(target);
                    if (!string.IsNullOrEmpty(arguments)) start.Arguments = arguments;
                    start.UseShellExecute = true;
                    Process.Start(start);
                }
            }
            catch (Win32Exception error)
            {
                throw new ComputerException("app_not_found", "Windows could not open \"" + target + "\": " + error.Message + " Use computer_apps with action \"list\" and a query to find the installed name.");
            }
            int waitMs = Math.Max(0, Math.Min(20000, a.Int("waitMs", 8000)));
            uint start2 = Ticks.Now();
            IntPtr opened = IntPtr.Zero;
            while (Ticks.Since(start2) < waitMs)
            {
                Thread.Sleep(150);
                IntPtr foreground = Native.GetForegroundWindow();
                foreach (IntPtr hwnd in TopWindows())
                {
                    if (before.Contains(hwnd)) continue;
                    if (opened == IntPtr.Zero || hwnd == foreground) opened = hwnd;
                }
                if (opened != IntPtr.Zero && Ticks.Since(start2) > 400) break;
                if (opened == IntPtr.Zero && foreground != foregroundBefore && foreground != IntPtr.Zero && Ticks.Since(start2) > 1500)
                {
                    opened = Native.GetAncestor(foreground, Native.GA_ROOT);
                    break;
                }
            }
            Dictionary<string, object> json = new Dictionary<string, object>();
            json["launched"] = true;
            json["via"] = via;
            if (matches.Count > 0) json["app"] = matches[0].Name;
            WindowInfo info = opened == IntPtr.Zero ? null : Describe(opened);
            json["window"] = info == null ? null : info.ToJson();
            if (info == null) json["note"] = "No new window appeared yet. It may still be starting, or it opened in an existing window: list windows or take a snapshot.";
            return json;
        }

        // ---------------------------------------------------------------- accessibility tree

        static readonly CacheRequest TreeRequest = BuildRequest(TreeScope.Element);
        static readonly CacheRequest SubtreeRequest = BuildRequest(TreeScope.Subtree);

        /** The whole tree in one cross-process call, or null when it takes longer than ms. */
        static AutomationElement Prefetch(AutomationElement root, int ms)
        {
            AutomationElement result = null;
            Thread thread = new Thread(delegate()
            {
                EnsureThreadDpi();
                try { result = root.GetUpdatedCache(SubtreeRequest); }
                catch (Exception) { result = null; }
            });
            thread.SetApartmentState(ApartmentState.MTA);
            thread.IsBackground = true;
            thread.Start();
            return thread.Join(ms) ? result : null;
        }

        static CacheRequest BuildRequest(TreeScope scope)
        {
            CacheRequest request = new CacheRequest();
            request.TreeFilter = Automation.ControlViewCondition;
            request.TreeScope = scope;
            request.AutomationElementMode = AutomationElementMode.Full;
            AutomationProperty[] properties = new AutomationProperty[]
            {
                AutomationElement.NameProperty, AutomationElement.ControlTypeProperty, AutomationElement.BoundingRectangleProperty,
                AutomationElement.IsEnabledProperty, AutomationElement.IsOffscreenProperty, AutomationElement.HasKeyboardFocusProperty,
                AutomationElement.IsPasswordProperty, AutomationElement.AutomationIdProperty, AutomationElement.ClassNameProperty,
                AutomationElement.IsInvokePatternAvailableProperty, AutomationElement.IsValuePatternAvailableProperty,
                AutomationElement.IsTogglePatternAvailableProperty, AutomationElement.IsExpandCollapsePatternAvailableProperty,
                AutomationElement.IsSelectionItemPatternAvailableProperty, AutomationElement.IsRangeValuePatternAvailableProperty,
                AutomationElement.IsScrollPatternAvailableProperty,
                ValuePattern.ValueProperty, ValuePattern.IsReadOnlyProperty, TogglePattern.ToggleStateProperty,
                ExpandCollapsePattern.ExpandCollapseStateProperty, SelectionItemPattern.IsSelectedProperty, RangeValuePattern.ValueProperty,
            };
            foreach (AutomationProperty property in properties) request.Add(property);
            return request;
        }

        static object Cached(AutomationElement element, AutomationProperty property)
        {
            try
            {
                object value = element.GetCachedPropertyValue(property, true);
                return value == AutomationElement.NotSupported ? null : value;
            }
            catch (InvalidOperationException) { return null; }
        }

        static bool CachedBool(AutomationElement element, AutomationProperty property)
        {
            object value = Cached(element, property);
            return value is bool && (bool)value;
        }

        static string Role(ControlType type)
        {
            if (type == null) return "element";
            if (type == ControlType.Button) return "button";
            if (type == ControlType.CheckBox) return "checkbox";
            if (type == ControlType.ComboBox) return "combobox";
            if (type == ControlType.Edit) return "textbox";
            if (type == ControlType.Hyperlink) return "link";
            if (type == ControlType.ListItem) return "listitem";
            if (type == ControlType.List) return "list";
            if (type == ControlType.MenuItem) return "menuitem";
            if (type == ControlType.Menu) return "menu";
            if (type == ControlType.MenuBar) return "menubar";
            if (type == ControlType.RadioButton) return "radio";
            if (type == ControlType.Slider) return "slider";
            if (type == ControlType.Spinner) return "spinbutton";
            if (type == ControlType.SplitButton) return "splitbutton";
            if (type == ControlType.TabItem) return "tab";
            if (type == ControlType.Tab) return "tablist";
            if (type == ControlType.TreeItem) return "treeitem";
            if (type == ControlType.Tree) return "tree";
            if (type == ControlType.DataItem) return "row";
            if (type == ControlType.DataGrid || type == ControlType.Table) return "grid";
            if (type == ControlType.Header) return "header";
            if (type == ControlType.HeaderItem) return "columnheader";
            if (type == ControlType.Document) return "document";
            if (type == ControlType.Text) return "text";
            if (type == ControlType.Image) return "image";
            if (type == ControlType.ToolBar) return "toolbar";
            if (type == ControlType.StatusBar) return "statusbar";
            if (type == ControlType.TitleBar) return "titlebar";
            if (type == ControlType.Window) return "window";
            if (type == ControlType.Pane) return "pane";
            if (type == ControlType.Group) return "group";
            if (type == ControlType.ProgressBar) return "progressbar";
            if (type == ControlType.ScrollBar) return "scrollbar";
            if (type == ControlType.Calendar) return "calendar";
            if (type == ControlType.ToolTip) return "tooltip";
            if (type == ControlType.Separator) return "separator";
            if (type == ControlType.Thumb) return "thumb";
            if (type == ControlType.Custom) return "custom";
            return "element";
        }

        static bool IsInteractive(ControlType type)
        {
            return type == ControlType.Button || type == ControlType.CheckBox || type == ControlType.ComboBox || type == ControlType.Edit
                || type == ControlType.Hyperlink || type == ControlType.ListItem || type == ControlType.MenuItem || type == ControlType.RadioButton
                || type == ControlType.Slider || type == ControlType.Spinner || type == ControlType.SplitButton || type == ControlType.TabItem
                || type == ControlType.TreeItem || type == ControlType.DataItem || type == ControlType.HeaderItem || type == ControlType.Document;
        }

        static bool IsNoise(ControlType type)
        {
            return type == ControlType.ScrollBar || type == ControlType.Thumb || type == ControlType.Separator || type == ControlType.TitleBar;
        }

        static string Quote(string value, int max)
        {
            string flat = value.Replace("\r\n", " ").Replace('\n', ' ').Replace('\r', ' ').Replace('\t', ' ').Trim();
            if (flat.Length > max) flat = flat.Substring(0, max) + "...";
            return "\"" + flat.Replace("\\", "\\\\").Replace("\"", "\\\"") + "\"";
        }

        sealed class TreeWalk
        {
            public Snapshot Snapshot;
            public StringBuilder Text = new StringBuilder();
            public int Visited;
            public int MaxNodes;
            public int MaxChars;
            public uint Started;
            public int TimeoutMs;
            public bool Truncated;
            public string FocusedRef;
            public int NextRef = 1;
            public bool Debug;
            public bool Prefetched;
            public TreeWalker Walker = new TreeWalker(Automation.ControlViewCondition);
            public bool OverBudget()
            {
                if (Visited >= MaxNodes || Text.Length >= MaxChars || Ticks.Since(Started) >= TimeoutMs) { Truncated = true; return true; }
                return false;
            }
        }

        static void Visit(TreeWalk walk, AutomationElement element, int depth, bool isRoot)
        {
            if (walk.OverBudget() || depth > 60) return;
            walk.Visited++;
            ControlType type = Cached(element, AutomationElement.ControlTypeProperty) as ControlType;
            object boundsValue = Cached(element, AutomationElement.BoundingRectangleProperty);
            System.Windows.Rect bounds = boundsValue is System.Windows.Rect ? (System.Windows.Rect)boundsValue : System.Windows.Rect.Empty;
            bool offscreen = CachedBool(element, AutomationElement.IsOffscreenProperty);
            string name = Convert.ToString(Cached(element, AutomationElement.NameProperty) ?? "", CultureInfo.InvariantCulture).Trim();
            if (walk.Debug) walk.Text.Append(' ', depth * 2).Append("# ").Append(type == null ? "null" : type.ProgrammaticName).Append(' ').Append(Quote(name, 60)).Append(" off=").Append(offscreen).Append(" rect=").Append(bounds.ToString(CultureInfo.InvariantCulture)).Append('\n');
            if (!isRoot && (offscreen || bounds.IsEmpty || bounds.Width <= 0 || bounds.Height <= 0) && type != ControlType.MenuItem) return;
            if (IsNoise(type)) return;
            if (type == ControlType.TitleBar)
            {
                // Only its buttons (minimize, maximize, close) are worth a line.
                foreach (AutomationElement button in Children(walk, element)) Visit(walk, button, depth, false);
                return;
            }
            bool interactive = IsInteractive(type)
                || CachedBool(element, AutomationElement.IsInvokePatternAvailableProperty)
                || CachedBool(element, AutomationElement.IsTogglePatternAvailableProperty)
                || CachedBool(element, AutomationElement.IsSelectionItemPatternAvailableProperty)
                || CachedBool(element, AutomationElement.IsExpandCollapsePatternAvailableProperty);
            bool shown = isRoot || interactive || name.Length > 0;
            int childDepth = depth;
            if (shown)
            {
                string reference = "e" + walk.NextRef++;
                walk.Snapshot.Refs[reference] = element;
                StringBuilder line = new StringBuilder();
                line.Append(' ', depth * 2).Append("- ").Append(Role(type));
                if (name.Length > 0) line.Append(' ').Append(Quote(name, 120));
                line.Append(" [ref=").Append(reference).Append(']');
                if (!CachedBool(element, AutomationElement.IsEnabledProperty)) line.Append(" [disabled]");
                if (CachedBool(element, AutomationElement.HasKeyboardFocusProperty)) { line.Append(" [focused]"); walk.FocusedRef = reference; }
                object toggle = Cached(element, TogglePattern.ToggleStateProperty);
                if (toggle is ToggleState) line.Append((ToggleState)toggle == ToggleState.On ? " [checked]" : (ToggleState)toggle == ToggleState.Off ? " [unchecked]" : " [mixed]");
                object expand = Cached(element, ExpandCollapsePattern.ExpandCollapseStateProperty);
                if (expand is ExpandCollapseState && (ExpandCollapseState)expand != ExpandCollapseState.LeafNode)
                    line.Append((ExpandCollapseState)expand == ExpandCollapseState.Collapsed ? " [collapsed]" : " [expanded]");
                if (CachedBool(element, SelectionItemPattern.IsSelectedProperty)) line.Append(" [selected]");
                bool password = CachedBool(element, AutomationElement.IsPasswordProperty);
                if (password) line.Append(" [password]");
                else if (type == ControlType.Edit || type == ControlType.ComboBox || type == ControlType.Document || type == ControlType.Spinner)
                {
                    object value = Cached(element, ValuePattern.ValueProperty);
                    string text = value as string;
                    if (!string.IsNullOrEmpty(text) && text != name) line.Append(": ").Append(Quote(text, type == ControlType.Document ? 600 : 200));
                    if (CachedBool(element, ValuePattern.IsReadOnlyProperty) && type == ControlType.Edit) line.Append(" [readonly]");
                }
                else if (type == ControlType.Slider || type == ControlType.ProgressBar)
                {
                    object value = Cached(element, RangeValuePattern.ValueProperty);
                    if (value is double) line.Append(": ").Append(((double)value).ToString("0.##", CultureInfo.InvariantCulture));
                }
                walk.Text.Append(line).Append('\n');
                childDepth = depth + 1;
            }
            foreach (AutomationElement child in Children(walk, element))
            {
                if (walk.OverBudget()) break;
                Visit(walk, child, childDepth, false);
            }
        }

        /** From the subtree fetched in one call when there is one, else one call per step. */
        static IEnumerable<AutomationElement> Children(TreeWalk walk, AutomationElement element)
        {
            if (walk.Prefetched)
            {
                AutomationElementCollection cached;
                try { cached = element.CachedChildren; }
                catch (InvalidOperationException) { yield break; }
                foreach (AutomationElement child in cached) yield return child;
                yield break;
            }
            AutomationElement next;
            try { next = walk.Walker.GetFirstChild(element, TreeRequest); }
            catch (ElementNotAvailableException) { yield break; }
            while (next != null)
            {
                yield return next;
                try { next = walk.Walker.GetNextSibling(next, TreeRequest); }
                catch (ElementNotAvailableException) { yield break; }
            }
        }

        /** Menus and pop-ups open as their own top-level windows, outside the window's tree. */
        static List<IntPtr> PopupsOf(IntPtr window, uint pid)
        {
            List<IntPtr> popups = new List<IntPtr>();
            Native.EnumWindows(delegate(IntPtr hwnd, IntPtr data)
            {
                if (hwnd == window || !Native.IsWindowVisible(hwnd) || IsCloaked(hwnd)) return true;
                string className = ClassOf(hwnd);
                uint owner;
                Native.GetWindowThreadProcessId(hwnd, out owner);
                bool menu = className == "#32768";
                bool popup = owner == pid && (Native.GetWindowLong(hwnd, Native.GWL_STYLE) & Native.WS_POPUP) != 0;
                if (menu || popup) popups.Add(hwnd);
                return true;
            }, IntPtr.Zero);
            return popups;
        }

        static T RunWithTimeout<T>(Func<T> work, int timeoutMs, string what)
        {
            T result = default(T);
            Exception failure = null;
            Thread thread = new Thread(delegate()
            {
                EnsureThreadDpi();
                try { result = work(); }
                catch (Exception error) { failure = error; }
            });
            thread.SetApartmentState(ApartmentState.MTA);
            thread.IsBackground = true;
            thread.Start();
            if (!thread.Join(timeoutMs)) throw new ComputerException("timeout", what + " took longer than " + (timeoutMs / 1000.0).ToString("0.#", CultureInfo.InvariantCulture) + " s. The app may be busy or showing a dialog.");
            if (failure != null)
            {
                if (failure is ComputerException) throw failure;
                if (failure is ElementNotAvailableException) throw new ComputerException("stale_ref", "That element is gone. Take a new snapshot.");
                throw new ComputerException("helper_error", failure.GetType().Name + ": " + failure.Message);
            }
            return result;
        }

        static object Tree(Args a)
        {
            RequireUsableDesktop();
            IntPtr hwnd = WindowArg(a, "window", true);
            WindowInfo info = Describe(hwnd);
            RefuseProtected(info);
            string key = a.Str("key", "default");
            int maxNodes = Math.Max(50, a.Int("maxNodes", 4000));
            int maxChars = Math.Max(1000, a.Int("maxChars", 20000));
            int timeoutMs = Math.Max(500, a.Int("timeoutMs", 5000));
            Snapshot snapshot = new Snapshot();
            snapshot.Window = hwnd;
            // Chromium-based windows (browsers, Electron apps) expose every page node, so they are
            // read step by step within the budget; others come back whole in one call.
            bool prefetch = a.Bool("prefetch", !info.ClassName.StartsWith("Chrome_WidgetWin", StringComparison.Ordinal));
            TreeWalk walk = RunWithTimeout(delegate()
            {
                TreeWalk w = new TreeWalk();
                w.Snapshot = snapshot; w.MaxNodes = maxNodes; w.MaxChars = maxChars; w.Started = Ticks.Now(); w.TimeoutMs = timeoutMs - 300;
                w.Debug = a.Bool("debug", false);
                List<IntPtr> roots = new List<IntPtr>();
                roots.Add(hwnd);
                roots.AddRange(PopupsOf(hwnd, info.Pid));
                foreach (IntPtr window in roots)
                {
                    if (w.OverBudget()) break;
                    AutomationElement root;
                    try { root = AutomationElement.FromHandle(window); }
                    catch (ElementNotAvailableException) { continue; }
                    AutomationElement whole = prefetch ? Prefetch(root, Math.Min(2500, timeoutMs / 2)) : null;
                    w.Prefetched = whole != null;
                    try { Visit(w, whole ?? root.GetUpdatedCache(TreeRequest), 0, true); }
                    catch (ElementNotAvailableException) { }
                }
                return w;
            }, timeoutMs + 2000, "Reading the window's controls");
            Remember(key, snapshot);
            if (a.Bool("acknowledge", true)) acknowledgedTick = Ticks.Now();
            Dictionary<string, object> json = new Dictionary<string, object>();
            json["window"] = info.ToJson();
            json["tree"] = walk.Text.ToString();
            json["refs"] = walk.NextRef - 1;
            json["truncated"] = walk.Truncated;
            if (walk.FocusedRef != null) json["focused"] = walk.FocusedRef;
            return json;
        }

        static void Remember(string key, Snapshot snapshot)
        {
            snapshots[key] = snapshot;
            snapshotOrder.Remove(key);
            snapshotOrder.Add(key);
            while (snapshotOrder.Count > 16)
            {
                snapshots.Remove(snapshotOrder[0]);
                snapshotOrder.RemoveAt(0);
            }
        }

        static AutomationElement Lookup(string key, string reference)
        {
            Snapshot snapshot;
            if (!snapshots.TryGetValue(key, out snapshot))
                throw new ComputerException("stale_ref", "No snapshot holds " + reference + ". Take a snapshot first; refs come from the latest one.");
            AutomationElement element;
            if (!snapshot.Refs.TryGetValue(reference, out element))
                throw new ComputerException("stale_ref", reference + " is not in the latest snapshot. Refs change with every snapshot; take a new one.");
            return element;
        }

        // ---------------------------------------------------------------- input

        static void Inject(Native.INPUT[] inputs)
        {
            // Stamped before sending as well, so the cursor label never takes this input for the person's.
            injectedTick = Ticks.Now();
            uint sent = Native.SendInput((uint)inputs.Length, inputs, Marshal.SizeOf(typeof(Native.INPUT)));
            injectedTick = Ticks.Now();
            if (sent != inputs.Length)
                throw new ComputerException("input_blocked", "Windows blocked the input. The window in front may run as administrator, or the computer is locked.");
        }

        /** Input in the last second that is not the agent's: the person is using the computer right now. */
        static bool UserBusy(uint lastInput)
        {
            uint injected = injectedTick;
            return Ticks.Since(lastInput) < 1000 && (injected == 0 || Ticks.Between(injected, lastInput) > 250);
        }

        /**
         * Whether the person used the mouse or keyboard after this tick or the agent's latest input,
         * whichever is later; 250 ms lets the agent's own input land. GuardUser and the cursor label
         * share it, so they always agree on who has the computer.
         */
        internal static bool UserInputAfter(uint tick, uint lastInput)
        {
            uint baseline = injectedTick;
            if (tick != 0 && (baseline == 0 || Ticks.Between(baseline, tick) > 0)) baseline = tick;
            return baseline != 0 && Ticks.Between(baseline, lastInput) > 250;
        }

        static void GuardUser()
        {
            uint lastInput = Ticks.LastInput();
            if (UserBusy(lastInput))
                throw new ComputerException("user_active", "The user is using the mouse or keyboard right now. Wait a few seconds, take a new snapshot, then try again.");
            if (UserInputAfter(acknowledgedTick, lastInput))
                throw new ComputerException("user_took_over", "The user used the mouse or keyboard since your last look at the screen. Take a new snapshot before acting: things may have moved.");
        }

        static Native.INPUT MouseInput(uint flags, int dx, int dy, int data)
        {
            Native.INPUT input = new Native.INPUT();
            input.type = Native.INPUT_MOUSE;
            input.U.mi.dwFlags = flags; input.U.mi.dx = dx; input.U.mi.dy = dy; input.U.mi.mouseData = data;
            return input;
        }

        static void MoveTo(int x, int y)
        {
            int left = Native.GetSystemMetrics(Native.SM_XVIRTUALSCREEN), top = Native.GetSystemMetrics(Native.SM_YVIRTUALSCREEN);
            int width = Math.Max(2, Native.GetSystemMetrics(Native.SM_CXVIRTUALSCREEN)), height = Math.Max(2, Native.GetSystemMetrics(Native.SM_CYVIRTUALSCREEN));
            int nx = (int)Math.Round((x - left) * 65535.0 / (width - 1));
            int ny = (int)Math.Round((y - top) * 65535.0 / (height - 1));
            Inject(new Native.INPUT[] { MouseInput(Native.MOUSEEVENTF_MOVE | Native.MOUSEEVENTF_ABSOLUTE | Native.MOUSEEVENTF_VIRTUALDESK, nx, ny, 0) });
            Native.SetCursorPos(x, y);
            Thread.Sleep(25);
        }

        static void Buttons(string button, bool down)
        {
            uint flag;
            if (button == "right") flag = down ? Native.MOUSEEVENTF_RIGHTDOWN : Native.MOUSEEVENTF_RIGHTUP;
            else if (button == "middle") flag = down ? Native.MOUSEEVENTF_MIDDLEDOWN : Native.MOUSEEVENTF_MIDDLEUP;
            else flag = down ? Native.MOUSEEVENTF_LEFTDOWN : Native.MOUSEEVENTF_LEFTUP;
            Inject(new Native.INPUT[] { MouseInput(flag, 0, 0, 0) });
        }

        static void Click(int x, int y, string button, int count)
        {
            MoveTo(x, y);
            for (int i = 0; i < count; i++)
            {
                Buttons(button, true);
                Thread.Sleep(35);
                Buttons(button, false);
                if (i + 1 < count) Thread.Sleep(Math.Min(90, (int)Native.GetDoubleClickTime() / 4));
            }
        }

        static void Drag(int fromX, int fromY, int toX, int toY)
        {
            MoveTo(fromX, fromY);
            Buttons("left", true);
            Thread.Sleep(80);
            const int steps = 14;
            for (int i = 1; i <= steps; i++)
            {
                MoveTo(fromX + (toX - fromX) * i / steps, fromY + (toY - fromY) * i / steps);
                Thread.Sleep(12);
            }
            Thread.Sleep(80);
            Buttons("left", false);
        }

        static void Wheel(int x, int y, bool hasPoint, string direction, int amount)
        {
            if (hasPoint) MoveTo(x, y);
            bool horizontal = direction == "left" || direction == "right";
            int sign = direction == "down" || direction == "left" ? -1 : 1;
            for (int i = 0; i < amount; i++)
            {
                Inject(new Native.INPUT[] { MouseInput(horizontal ? Native.MOUSEEVENTF_HWHEEL : Native.MOUSEEVENTF_WHEEL, 0, 0, sign * 120) });
                Thread.Sleep(30);
            }
        }

        static Native.INPUT KeyInput(ushort vk, bool up)
        {
            Native.INPUT input = new Native.INPUT();
            input.type = Native.INPUT_KEYBOARD;
            input.U.ki.wVk = vk;
            input.U.ki.wScan = (ushort)Native.MapVirtualKey(vk, 0);
            uint flags = up ? Native.KEYEVENTF_KEYUP : 0;
            if (IsExtended(vk)) flags |= Native.KEYEVENTF_EXTENDEDKEY;
            input.U.ki.dwFlags = flags;
            return input;
        }

        static bool IsExtended(ushort vk)
        {
            return (vk >= 0x21 && vk <= 0x28) || vk == 0x2D || vk == 0x2E || vk == 0x5B || vk == 0x5C || vk == 0x5D
                || vk == 0xA3 || vk == 0xA5 || vk == 0x6F || vk == 0x90 || vk == 0x2C;
        }

        static readonly Dictionary<string, ushort> KeyNames = BuildKeyNames();

        static Dictionary<string, ushort> BuildKeyNames()
        {
            Dictionary<string, ushort> keys = new Dictionary<string, ushort>(StringComparer.OrdinalIgnoreCase);
            keys["ctrl"] = 0x11; keys["control"] = 0x11; keys["shift"] = 0x10; keys["alt"] = 0x12; keys["option"] = 0x12;
            keys["win"] = 0x5B; keys["windows"] = 0x5B; keys["meta"] = 0x5B; keys["super"] = 0x5B; keys["cmd"] = 0x11; keys["command"] = 0x11;
            keys["enter"] = 0x0D; keys["return"] = 0x0D; keys["tab"] = 0x09; keys["space"] = 0x20; keys["backspace"] = 0x08;
            keys["escape"] = 0x1B; keys["esc"] = 0x1B; keys["delete"] = 0x2E; keys["del"] = 0x2E; keys["insert"] = 0x2D;
            keys["home"] = 0x24; keys["end"] = 0x23; keys["pageup"] = 0x21; keys["page_up"] = 0x21; keys["pagedown"] = 0x22; keys["page_down"] = 0x22;
            keys["left"] = 0x25; keys["up"] = 0x26; keys["right"] = 0x27; keys["down"] = 0x28;
            keys["arrowleft"] = 0x25; keys["arrowup"] = 0x26; keys["arrowright"] = 0x27; keys["arrowdown"] = 0x28;
            keys["capslock"] = 0x14; keys["numlock"] = 0x90; keys["scrolllock"] = 0x91; keys["printscreen"] = 0x2C; keys["print"] = 0x2C;
            keys["pause"] = 0x13; keys["menu"] = 0x5D; keys["apps"] = 0x5D; keys["contextmenu"] = 0x5D;
            keys["volumeup"] = 0xAF; keys["volumedown"] = 0xAE; keys["volumemute"] = 0xAD; keys["mute"] = 0xAD;
            keys["playpause"] = 0xB3; keys["mediaplaypause"] = 0xB3; keys["nexttrack"] = 0xB0; keys["prevtrack"] = 0xB1; keys["stop"] = 0xB2;
            for (int i = 1; i <= 24; i++) keys["f" + i] = (ushort)(0x70 + i - 1);
            return keys;
        }

        static ushort KeyCode(string name)
        {
            ushort vk;
            if (KeyNames.TryGetValue(name, out vk)) return vk;
            if (name.Length == 1)
            {
                char c = name[0];
                if (c >= 'a' && c <= 'z') return (ushort)char.ToUpperInvariant(c);
                if ((c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9')) return (ushort)c;
                short scan = Native.VkKeyScan(c);
                if (scan != -1) return (ushort)(scan & 0xFF);
            }
            throw new ComputerException("bad_request", "Unknown key \"" + name + "\". Use names like ctrl, shift, alt, win, enter, tab, esc, f5, left, pagedown, or one character.");
        }

        /** "ctrl+s", or several combos separated by spaces: "ctrl+a delete". */
        static void PressKeys(string keys)
        {
            string[] combos = keys.Trim().Split(new char[] { ' ' }, StringSplitOptions.RemoveEmptyEntries);
            if (combos.Length == 0) throw new ComputerException("bad_request", "keys is empty.");
            foreach (string combo in combos)
            {
                string[] parts = combo.Split('+');
                List<ushort> codes = new List<ushort>();
                foreach (string part in parts)
                {
                    if (part.Length == 0) { codes.Add(KeyCode("+")); continue; }
                    codes.Add(KeyCode(part));
                }
                bool hasCtrl = codes.Contains(0x11), hasAlt = codes.Contains(0x12);
                if (hasCtrl && hasAlt && codes.Contains(0x2E))
                    throw new ComputerException("bad_request", "Ctrl+Alt+Delete can only be pressed by the user.");
                List<Native.INPUT> inputs = new List<Native.INPUT>();
                foreach (ushort code in codes) inputs.Add(KeyInput(code, false));
                for (int i = codes.Count - 1; i >= 0; i--) inputs.Add(KeyInput(codes[i], true));
                Inject(inputs.ToArray());
                Thread.Sleep(40);
            }
        }

        static void TypeText(string text)
        {
            List<Native.INPUT> batch = new List<Native.INPUT>();
            for (int i = 0; i < text.Length; i++)
            {
                char c = text[i];
                if (c == '\r') { if (i + 1 < text.Length && text[i + 1] == '\n') continue; c = '\n'; }
                if (c == '\n' || c == '\t')
                {
                    ushort vk = c == '\n' ? (ushort)0x0D : (ushort)0x09;
                    batch.Add(KeyInput(vk, false));
                    batch.Add(KeyInput(vk, true));
                }
                else
                {
                    Native.INPUT down = new Native.INPUT();
                    down.type = Native.INPUT_KEYBOARD;
                    down.U.ki.wScan = c;
                    down.U.ki.dwFlags = Native.KEYEVENTF_UNICODE;
                    Native.INPUT up = down;
                    up.U.ki.dwFlags = Native.KEYEVENTF_UNICODE | Native.KEYEVENTF_KEYUP;
                    batch.Add(down);
                    batch.Add(up);
                }
                if (batch.Count >= 48)
                {
                    Inject(batch.ToArray());
                    batch.Clear();
                    Thread.Sleep(12);
                }
            }
            if (batch.Count > 0) Inject(batch.ToArray());
        }

        // ---------------------------------------------------------------- actions

        sealed class Target
        {
            public AutomationElement Element;
            public string Ref;
            public bool HasPoint;
            public int X;
            public int Y;
            public IntPtr Window;
        }

        static Target ResolveTarget(Args a, string refKey, string xKey, string yKey)
        {
            Target target = new Target();
            if (a.Has(refKey))
            {
                string key = a.Str("key", "default");
                target.Ref = a.Str(refKey, "");
                target.Element = Lookup(key, target.Ref);
                Snapshot snapshot;
                if (snapshots.TryGetValue(key, out snapshot)) target.Window = snapshot.Window;
            }
            else if (a.Has(xKey) && a.Has(yKey))
            {
                target.HasPoint = true;
                target.X = a.Int(xKey, 0);
                target.Y = a.Int(yKey, 0);
            }
            return target;
        }

        static string ElementLabel(AutomationElement element)
        {
            try
            {
                string name = element.Current.Name ?? "";
                return Role(element.Current.ControlType) + (name.Length > 0 ? " " + Quote(name, 80) : "");
            }
            catch (ElementNotAvailableException) { return "element"; }
        }

        /** Where to click an element: its clickable point, else the middle of its box. */
        static void PointOf(Target target)
        {
            if (target.HasPoint || target.Element == null) return;
            System.Windows.Point point;
            bool found = false;
            try { found = target.Element.TryGetClickablePoint(out point); }
            catch (ElementNotAvailableException) { throw new ComputerException("stale_ref", "That element is gone. Take a new snapshot."); }
            if (!found)
            {
                System.Windows.Rect rect = target.Element.Current.BoundingRectangle;
                if (rect.IsEmpty || rect.Width <= 0 || rect.Height <= 0)
                    throw new ComputerException("element_offscreen", "That element is not on screen. Scroll it into view or open its window first.");
                point = new System.Windows.Point(rect.X + rect.Width / 2, rect.Y + rect.Height / 2);
            }
            target.X = (int)Math.Round(point.X);
            target.Y = (int)Math.Round(point.Y);
            target.HasPoint = true;
        }

        static WindowInfo WindowAtPoint(int x, int y)
        {
            IntPtr hwnd = Native.WindowFromPoint(new Native.POINT(x, y));
            return hwnd == IntPtr.Zero ? null : Describe(Native.GetAncestor(hwnd, Native.GA_ROOT));
        }

        /** Before real input at a point: the window there must be one an agent may use. */
        static void PrepareMouse(Target target)
        {
            PointOf(target);
            bool onScreen = false;
            foreach (Display display in Displays())
                if (target.X >= display.X && target.Y >= display.Y && target.X < display.X + display.Width && target.Y < display.Y + display.Height) onScreen = true;
            if (!onScreen) throw new ComputerException("bad_request", "That point is outside every display.");
            if (target.Element != null && target.Window != IntPtr.Zero)
            {
                WindowInfo here = WindowAtPoint(target.X, target.Y);
                if (here == null || here.Handle != target.Window)
                {
                    WindowInfo owner = Describe(target.Window);
                    RefuseProtected(owner);
                    BringToFront(target.Window);
                    PointOf(Refresh(target));
                }
            }
            WindowInfo info = WindowAtPoint(target.X, target.Y);
            RefuseProtected(info);
            RefuseElevated(info);
        }

        static Target Refresh(Target target)
        {
            if (target.Element != null) target.HasPoint = false;
            return target;
        }

        static void PrepareKeyboard(Target target)
        {
            if (target.Element != null)
            {
                if (target.Window != IntPtr.Zero)
                {
                    WindowInfo owner = Describe(target.Window);
                    RefuseProtected(owner);
                    RefuseElevated(owner);
                    BringToFront(target.Window);
                }
                try { target.Element.SetFocus(); }
                catch (InvalidOperationException) { PrepareMouse(target); Click(target.X, target.Y, "left", 1); }
                Thread.Sleep(60);
            }
            else if (target.Window != IntPtr.Zero)
            {
                WindowInfo owner = Describe(target.Window);
                RefuseProtected(owner);
                RefuseElevated(owner);
                BringToFront(target.Window);
            }
            IntPtr foreground = Native.GetForegroundWindow();
            WindowInfo front = foreground == IntPtr.Zero ? null : Describe(Native.GetAncestor(foreground, Native.GA_ROOT));
            if (front == null) throw new ComputerException("window_not_found", "No window is in front to type into. Focus one first.");
            RefuseProtected(front);
            RefuseElevated(front);
        }

        static bool IsListLike(ControlType type)
        {
            return type == ControlType.ListItem || type == ControlType.TreeItem || type == ControlType.DataItem || type == ControlType.TabItem || type == ControlType.RadioButton;
        }

        /**
         * A click done through accessibility, without moving the cursor. "auto" uses only the
         * patterns that run the app's own click handling (invoke, toggle); selecting a list item
         * this way can skip the app's change event, so that waits for "pattern".
         */
        static string TryPatternClick(AutomationElement element, bool anyPattern)
        {
            ControlType type = element.Current.ControlType;
            object pattern;
            if (anyPattern && IsListLike(type) && element.TryGetCurrentPattern(SelectionItemPattern.Pattern, out pattern))
            {
                ((SelectionItemPattern)pattern).Select();
                return "select";
            }
            if (!anyPattern && IsListLike(type)) return null;
            if (element.TryGetCurrentPattern(InvokePattern.Pattern, out pattern))
            {
                InvokePattern invoke = (InvokePattern)pattern;
                Thread thread = new Thread(delegate() { try { invoke.Invoke(); } catch (Exception) { } });
                thread.IsBackground = true;
                thread.Start();
                // Some apps only return from Invoke once a dialog it opened closes.
                return thread.Join(2000) ? "invoke" : "invoke (still running: a dialog may be open)";
            }
            if (element.TryGetCurrentPattern(TogglePattern.Pattern, out pattern))
            {
                ((TogglePattern)pattern).Toggle();
                return "toggle";
            }
            if (!anyPattern) return null;
            if (element.TryGetCurrentPattern(SelectionItemPattern.Pattern, out pattern))
            {
                ((SelectionItemPattern)pattern).Select();
                return "select";
            }
            if (element.TryGetCurrentPattern(ExpandCollapsePattern.Pattern, out pattern))
            {
                ExpandCollapsePattern expand = (ExpandCollapsePattern)pattern;
                ExpandCollapseState state = expand.Current.ExpandCollapseState;
                if (state == ExpandCollapseState.Collapsed || state == ExpandCollapseState.PartiallyExpanded) { expand.Expand(); return "expand"; }
                if (state == ExpandCollapseState.Expanded) { expand.Collapse(); return "collapse"; }
            }
            return null;
        }

        static void RequireEnabled(AutomationElement element)
        {
            bool enabled;
            try { enabled = element.Current.IsEnabled; }
            catch (ElementNotAvailableException) { throw new ComputerException("stale_ref", "That element is gone. Take a new snapshot."); }
            if (!enabled) throw new ComputerException("element_disabled", "That control is disabled. Do what enables it first, or pick another.");
        }

        static AutomationElement ScrollableAncestor(AutomationElement element)
        {
            TreeWalker walker = TreeWalker.ControlViewWalker;
            AutomationElement current = element;
            for (int i = 0; i < 8 && current != null; i++)
            {
                object pattern;
                if (current.TryGetCurrentPattern(ScrollPattern.Pattern, out pattern))
                {
                    ScrollPattern scroll = (ScrollPattern)pattern;
                    if (scroll.Current.VerticallyScrollable || scroll.Current.HorizontallyScrollable) return current;
                }
                current = walker.GetParent(current);
            }
            return null;
        }

        static object Act(Args a)
        {
            RequireUsableDesktop();
            string action = a.Str("action", "");
            string input = a.Str("input", "auto");
            Target target = ResolveTarget(a, "ref", "x", "y");
            if (target.Element == null && !target.HasPoint && a.Has("window")) target.Window = WindowArg(a, "window", false);
            string method;
            string targetLabel = target.Element == null ? null : ElementLabel(target.Element);
            switch (action)
            {
                case "click":
                case "double_click":
                case "triple_click":
                case "right_click":
                case "middle_click":
                {
                    if (target.Element == null && !target.HasPoint) throw new ComputerException("bad_request", action + " needs ref, or x and y.");
                    if (target.Element != null) RequireEnabled(target.Element);
                    string button = action == "right_click" ? "right" : action == "middle_click" ? "middle" : "left";
                    int count = action == "double_click" ? 2 : action == "triple_click" ? 3 : 1;
                    method = null;
                    if (target.Element != null && input != "mouse" && button == "left")
                    {
                        if (count == 1) method = RunWithTimeout(delegate() { return TryPatternClick(target.Element, input == "pattern"); }, 5000, "Clicking");
                        else if (count == 2 && IsListLike(target.Element.Current.ControlType))
                        {
                            object pattern;
                            if (target.Element.TryGetCurrentPattern(InvokePattern.Pattern, out pattern))
                                method = RunWithTimeout(delegate() { ((InvokePattern)pattern).Invoke(); return "invoke"; }, 5000, "Opening");
                        }
                        if (method == null && input == "pattern") throw new ComputerException("pattern_unsupported", "That control has no accessibility action for " + action + ". Try input \"mouse\".");
                    }
                    if (method == null)
                    {
                        GuardUser();
                        PrepareMouse(target);
                        Click(target.X, target.Y, button, count);
                        method = "mouse";
                    }
                    break;
                }
                case "hover":
                case "move":
                {
                    if (target.Element == null && !target.HasPoint) throw new ComputerException("bad_request", action + " needs ref, or x and y.");
                    GuardUser();
                    PrepareMouse(target);
                    MoveTo(target.X, target.Y);
                    method = "mouse";
                    break;
                }
                case "drag":
                {
                    if (target.Element == null && !target.HasPoint) throw new ComputerException("bad_request", "drag needs a start: ref, or x and y.");
                    Target to = ResolveTarget(a, "toRef", "toX", "toY");
                    if (to.Element == null && !to.HasPoint) throw new ComputerException("bad_request", "drag needs an end: toRef, or toX and toY.");
                    GuardUser();
                    PrepareMouse(target);
                    PointOf(to);
                    WindowInfo end = WindowAtPoint(to.X, to.Y);
                    RefuseProtected(end);
                    Drag(target.X, target.Y, to.X, to.Y);
                    method = "mouse";
                    break;
                }
                case "scroll":
                {
                    string direction = a.Str("direction", "down");
                    if (direction != "up" && direction != "down" && direction != "left" && direction != "right")
                        throw new ComputerException("bad_request", "direction is up, down, left or right.");
                    int amount = Math.Max(1, Math.Min(50, a.Int("amount", 3)));
                    method = null;
                    if (target.Element != null && input != "mouse")
                    {
                        method = RunWithTimeout(delegate()
                        {
                            AutomationElement scrollable = ScrollableAncestor(target.Element);
                            if (scrollable == null) return null;
                            ScrollPattern scroll = (ScrollPattern)scrollable.GetCurrentPattern(ScrollPattern.Pattern);
                            ScrollAmount step = direction == "down" || direction == "right" ? ScrollAmount.SmallIncrement : ScrollAmount.SmallDecrement;
                            for (int i = 0; i < amount * 3; i++)
                            {
                                if (direction == "up" || direction == "down") scroll.ScrollVertical(step); else scroll.ScrollHorizontal(step);
                            }
                            return "scroll-pattern";
                        }, 5000, "Scrolling");
                    }
                    if (method == null)
                    {
                        GuardUser();
                        if (target.Element != null || target.HasPoint) PrepareMouse(target);
                        Wheel(target.X, target.Y, target.HasPoint, direction, amount);
                        method = "mouse";
                    }
                    break;
                }
                case "type":
                {
                    string text = a.Text("text");
                    if (text == null) throw new ComputerException("bad_request", "type needs text.");
                    bool clear = a.Bool("clear", false);
                    method = null;
                    if (target.Element != null && clear && input != "keyboard")
                    {
                        method = RunWithTimeout(delegate()
                        {
                            object pattern;
                            if (!target.Element.TryGetCurrentPattern(ValuePattern.Pattern, out pattern)) return null;
                            ValuePattern value = (ValuePattern)pattern;
                            if (value.Current.IsReadOnly) throw new ComputerException("element_readonly", "That field is read-only.");
                            value.SetValue(text);
                            return "set-value";
                        }, 5000, "Setting the text");
                    }
                    if (method == null)
                    {
                        GuardUser();
                        PrepareKeyboard(target);
                        if (clear) { PressKeys("ctrl+a"); PressKeys("delete"); }
                        TypeText(text);
                        method = "keyboard";
                    }
                    if (a.Bool("submit", false))
                    {
                        if (method != "keyboard") { GuardUser(); PrepareKeyboard(target); }
                        PressKeys("enter");
                    }
                    break;
                }
                case "key":
                {
                    string keys = a.Str("keys", "");
                    GuardUser();
                    PrepareKeyboard(target);
                    PressKeys(keys);
                    method = "keyboard";
                    break;
                }
                case "focus":
                {
                    if (target.Element == null) throw new ComputerException("bad_request", "focus needs ref.");
                    RunWithTimeout(delegate() { target.Element.SetFocus(); return true; }, 5000, "Focusing");
                    method = "focus";
                    break;
                }
                case "set_value":
                {
                    if (target.Element == null) throw new ComputerException("bad_request", "set_value needs ref.");
                    string value = a.Text("text");
                    if (value == null) throw new ComputerException("bad_request", "set_value needs text.");
                    method = RunWithTimeout(delegate()
                    {
                        object pattern;
                        if (target.Element.TryGetCurrentPattern(ValuePattern.Pattern, out pattern))
                        {
                            if (((ValuePattern)pattern).Current.IsReadOnly) throw new ComputerException("element_readonly", "That field is read-only.");
                            ((ValuePattern)pattern).SetValue(value);
                            return "set-value";
                        }
                        double number;
                        if (target.Element.TryGetCurrentPattern(RangeValuePattern.Pattern, out pattern) && double.TryParse(value, NumberStyles.Float, CultureInfo.InvariantCulture, out number))
                        {
                            ((RangeValuePattern)pattern).SetValue(number);
                            return "set-range";
                        }
                        throw new ComputerException("pattern_unsupported", "That control has no value to set. Click it and type instead.");
                    }, 5000, "Setting the value");
                    break;
                }
                case "select":
                {
                    if (target.Element == null) throw new ComputerException("bad_request", "select needs ref.");
                    string option = a.Text("text");
                    method = RunWithTimeout(delegate() { return SelectOption(target.Element, option); }, 8000, "Choosing the option");
                    break;
                }
                default:
                    throw new ComputerException("bad_request", "Unknown action \"" + action + "\".");
            }
            Thread.Sleep(Math.Max(0, Math.Min(3000, a.Int("settleMs", method == "mouse" || method == "keyboard" ? 250 : 150))));
            Dictionary<string, object> json = new Dictionary<string, object>();
            json["method"] = method;
            if (targetLabel != null) json["target"] = targetLabel;
            if (target.HasPoint) json["point"] = Point(target.X, target.Y);
            IntPtr foreground = Native.GetForegroundWindow();
            WindowInfo front = foreground == IntPtr.Zero ? null : Describe(Native.GetAncestor(foreground, Native.GA_ROOT));
            json["foreground"] = front == null ? null : front.ToJson();
            return json;
        }

        static string SelectOption(AutomationElement element, string option)
        {
            object pattern;
            if (option == null || option.Length == 0)
            {
                if (element.TryGetCurrentPattern(SelectionItemPattern.Pattern, out pattern)) { ((SelectionItemPattern)pattern).Select(); return "select"; }
                throw new ComputerException("bad_request", "select needs text: the option to choose.");
            }
            bool expanded = false;
            if (element.TryGetCurrentPattern(ExpandCollapsePattern.Pattern, out pattern))
            {
                try { ((ExpandCollapsePattern)pattern).Expand(); expanded = true; Thread.Sleep(200); } catch (InvalidOperationException) { }
            }
            AutomationElementCollection items = element.FindAll(TreeScope.Descendants, new OrCondition(
                new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.ListItem),
                new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.MenuItem),
                new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.TreeItem),
                new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.DataItem)));
            AutomationElement match = null;
            foreach (AutomationElement item in items)
                if (string.Equals(item.Current.Name.Trim(), option.Trim(), StringComparison.OrdinalIgnoreCase)) { match = item; break; }
            if (match == null)
                foreach (AutomationElement item in items)
                    if (item.Current.Name.IndexOf(option.Trim(), StringComparison.OrdinalIgnoreCase) >= 0) { match = item; break; }
            if (match == null)
            {
                if (element.TryGetCurrentPattern(ValuePattern.Pattern, out pattern) && !((ValuePattern)pattern).Current.IsReadOnly)
                {
                    ((ValuePattern)pattern).SetValue(option);
                    return "set-value";
                }
                if (expanded && element.TryGetCurrentPattern(ExpandCollapsePattern.Pattern, out pattern)) ((ExpandCollapsePattern)pattern).Collapse();
                throw new ComputerException("element_not_found", "No option named " + Quote(option, 60) + ". Take a snapshot with the list open to see its options.");
            }
            if (match.TryGetCurrentPattern(SelectionItemPattern.Pattern, out pattern)) ((SelectionItemPattern)pattern).Select();
            else if (match.TryGetCurrentPattern(InvokePattern.Pattern, out pattern)) ((InvokePattern)pattern).Invoke();
            else throw new ComputerException("pattern_unsupported", "That option cannot be chosen through accessibility. Click it instead.");
            if (expanded && element.TryGetCurrentPattern(ExpandCollapsePattern.Pattern, out pattern))
            {
                try { ((ExpandCollapsePattern)pattern).Collapse(); } catch (InvalidOperationException) { }
            }
            return "select";
        }
    }
}
`;
