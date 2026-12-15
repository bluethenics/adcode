export function Mark({ size = 20 }: { size?: number; accent?: boolean }) {
  return <img className="ac-mark" src="/icon.svg" width={size} height={size} alt="" draggable={false} />;
}
