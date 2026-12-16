import { useState } from "react";
import { T, useGT } from "gt-react";
import { DEFAULT_UNIFIED_SETTINGS } from "@t3tools/contracts/settings";
import {
  resolveProviderSkillSourceKind,
  type ProviderSkillSourceKind,
} from "@t3tools/client-runtime/providerSkills";
import { formatProviderSkillDisplayName } from "@t3tools/shared/inlineSkills";

import {
  arrangeSkillMenu,
  searchProviderSkills,
  type SkillMenuPreferences,
} from "../../providerSkillSearch";
import { useEnvironmentProviders } from "../../state/environments";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  DialogTrigger,
} from "../ui/dialog";
import { Input } from "../ui/input";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { useSettingsScope } from "./SettingsScopeContext";
import { SettingResetButton, SettingsRow } from "./settingsLayout";
import { useSearchableSetting } from "./settingsSearch";
import { useScopedSettings, useUpdateScopedSettings } from "./useScopedSettings";

type Priority = SkillMenuPreferences["skillMenuPriorities"][string] | "normal";

function SkillList() {
  const gt = useGT();
  const { environment } = useSettingsScope();
  const providerMap = useEnvironmentProviders();
  const providers = environment
    ? (providerMap.get(environment.environmentId) ?? [])
    : [...providerMap.values()].flat();
  const settings = useScopedSettings();
  const update = useUpdateScopedSettings();
  const [query, setQuery] = useState("");
  const [source, setSource] = useState("all");
  const [limit, setLimit] = useState(40);
  const all = arrangeSkillMenu(
    providers.flatMap((provider) => [
      ...provider.skills,
      ...(provider.workspaceSnapshots ?? []).flatMap((snapshot) => snapshot.skills),
    ]),
    settings,
    true,
  );
  const sources = {
    repo: gt`Repository`,
    project: gt`Project`,
    personal: gt`Personal`,
    system: gt`System`,
    app: gt`Apps`,
    other: gt`Other`,
  } satisfies Record<ProviderSkillSourceKind, string>;
  const order = { default: gt`Provider order`, name: gt`Name`, source: gt`Source` };
  const labels = {
    normal: gt`Normal`,
    pinned: gt`Pinned`,
    later: gt`Last`,
    hidden: gt`Hidden`,
  } satisfies Record<Priority, string>;
  const priorities = settings.skillMenuPriorities;
  const groups = new Set(all.map(resolveProviderSkillSourceKind));
  const filtered =
    source === "all"
      ? all
      : all.filter((skill) => resolveProviderSkillSourceKind(skill) === source);
  const matches = query.trim() ? searchProviderSkills(filtered, query) : filtered;
  const setPriority = (names: readonly string[], next: Priority) => {
    const changes = new Map(Object.entries(priorities));
    for (const name of names) {
      if (next === "normal") changes.delete(name);
      else changes.set(name, next);
    }
    update({ skillMenuPriorities: Object.fromEntries(changes) });
  };
  return (
    <DialogPanel>
      <Input
        type="search"
        aria-label={gt`Search skills`}
        placeholder={gt`Search skills`}
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setLimit(40);
        }}
      />
      <div className="grid gap-2 sm:grid-cols-2">
        <Select
          value={source}
          onValueChange={(value) => {
            setSource(value ?? "all");
            setLimit(40);
          }}
        >
          <SelectTrigger size="sm" aria-label={gt`Filter by source`}>
            <SelectValue>
              {source === "all" ? gt`All sources` : sources[source as ProviderSkillSourceKind]}
            </SelectValue>
          </SelectTrigger>
          <SelectPopup>
            <SelectItem value="all">{gt`All sources`}</SelectItem>
            {[...groups].map((group) => (
              <SelectItem key={group} value={group}>
                {sources[group]}
              </SelectItem>
            ))}
          </SelectPopup>
        </Select>
        <Select
          value={settings.skillMenuOrder}
          onValueChange={(value) => {
            if (value === "name" || value === "default" || value === "source")
              update({ skillMenuOrder: value });
          }}
        >
          <SelectTrigger size="sm" aria-label={gt`Sort skills`}>
            <SelectValue>{order[settings.skillMenuOrder]}</SelectValue>
          </SelectTrigger>
          <SelectPopup>
            {Object.entries(order).map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectPopup>
        </Select>
      </div>
      {source !== "all" && !query.trim() && filtered.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              setPriority(
                filtered.map((skill) => skill.name),
                "hidden",
              )
            }
          >
            <T>Hide group</T>
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              setPriority(
                filtered.map((skill) => skill.name),
                "normal",
              )
            }
          >
            <T>Reset group</T>
          </Button>
        </div>
      ) : null}
      {matches.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {all.length
            ? gt`No matching skills`
            : gt`Open a chat with a provider that offers skills, then return here.`}
        </p>
      ) : (
        <ul className="divide-y divide-border">
          {matches.slice(0, limit).map((skill) => {
            const name = formatProviderSkillDisplayName(skill);
            const priority = Object.hasOwn(priorities, skill.name)
              ? (priorities[skill.name] ?? "normal")
              : "normal";
            return (
              <li
                key={skill.name}
                className="flex flex-wrap items-center justify-between gap-3 py-2"
              >
                <div className="min-w-0 flex-1 basis-24">
                  <div className="wrap-anywhere text-sm font-medium">{name}</div>
                  <div className="text-xs text-muted-foreground">
                    {sources[resolveProviderSkillSourceKind(skill)]}
                  </div>
                </div>
                <div className="w-36 shrink-0">
                  <Select
                    value={priority}
                    onValueChange={(value) => {
                      if (
                        value === "pinned" ||
                        value === "later" ||
                        value === "normal" ||
                        value === "hidden"
                      )
                        setPriority([skill.name], value);
                    }}
                  >
                    <SelectTrigger size="sm" aria-label={gt`Priority for ${{ name }}`}>
                      <SelectValue>{labels[priority]}</SelectValue>
                    </SelectTrigger>
                    <SelectPopup>
                      {Object.entries(labels).map(([value, label]) => (
                        <SelectItem key={value} value={value}>
                          {label}
                        </SelectItem>
                      ))}
                    </SelectPopup>
                  </Select>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {matches.length > limit ? (
        <Button variant="outline" onClick={() => setLimit(limit + 40)}>
          <T>Show more</T>
        </Button>
      ) : null}
    </DialogPanel>
  );
}

export function SkillMenuSettings() {
  const gt = useGT();
  const setting = useSearchableSetting();
  const settings = useScopedSettings();
  const update = useUpdateScopedSettings();
  return (
    <SettingsRow
      {...setting("skill-shortcuts")}
      description={gt`Pin frequent skills, change their order or hide a group from chat suggestions.`}
      resetAction={
        settings.skillMenuOrder !== "default" ||
        Object.keys(settings.skillMenuPriorities).length ? (
          <SettingResetButton
            ariaLabel={gt`Reset skill shortcuts`}
            onClick={() =>
              update({
                skillMenuPriorities: DEFAULT_UNIFIED_SETTINGS.skillMenuPriorities,
                skillMenuOrder: DEFAULT_UNIFIED_SETTINGS.skillMenuOrder,
              })
            }
          />
        ) : null
      }
      control={
        <Dialog>
          <DialogTrigger render={<Button variant="outline" size="sm" />}>
            <T>Manage skills</T>
          </DialogTrigger>
          <DialogPopup>
            <DialogHeader>
              <DialogTitle>
                <T>Skill shortcuts</T>
              </DialogTitle>
              <DialogDescription>
                <T>
                  Choices apply to skills with the same name on this device. Hidden skills stay
                  installed and available to agents.
                </T>
              </DialogDescription>
            </DialogHeader>
            <SkillList />
          </DialogPopup>
        </Dialog>
      }
    />
  );
}
