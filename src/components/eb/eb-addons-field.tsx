'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { catalogQuery } from '@/lib/api/catalog';
import { EB_ADDON_LIST, MAX_EB_ADDONS, type AddonList } from '@/shared';

const key = (name: string) => name.trim().toLowerCase();

/**
 * The add-on covers of an Employee Benefits case (GMC, GPA, GTLI): ticked from the product's list
 * of the add-on master, plus any number of the case's own, typed here and removed at
 * will. A master cover the case already has stays listed after the master switches it off, so it
 * can still be unticked. All of them print on the documents.
 */
export function EbAddonsField({
  value,
  onChange,
  disabled,
  list = EB_ADDON_LIST,
}: {
  value: readonly string[];
  onChange: (value: string[]) => void;
  disabled: boolean;
  list?: AddonList;
}) {
  const addons = useQuery(catalogQuery('addons'));
  const [draft, setDraft] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  if (addons.isPending) {
    return <p className="text-sm text-muted-foreground">Loading the add-on covers…</p>;
  }
  if (addons.isError) {
    return (
      <p role="alert" className="text-sm text-destructive">
        The add-on covers could not be loaded.
      </p>
    );
  }
  const chosen = new Set(value.map(key));
  const master = addons.data.filter((item) => item.list === list);
  const listed = master
    .filter((item) => item.active || chosen.has(key(item.name)))
    .map((item) => item.name);
  // The case's own covers: those the master does not have (typed for this case).
  const own = value.filter((name) => !master.some((item) => key(item.name) === key(name)));
  const toggle = (name: string, on: boolean) =>
    onChange(on ? [...value, name] : value.filter((item) => key(item) !== key(name)));
  const add = () => {
    const name = draft.trim();
    if (!name) return;
    if (chosen.has(key(name))) {
      setProblem(`${name} is already on the case.`);
      return;
    }
    const fromMaster = master.find((item) => key(item.name) === key(name));
    if (fromMaster && !fromMaster.active) {
      setProblem(`${fromMaster.name} is switched off in the add-on master.`);
      return;
    }
    if (value.length >= MAX_EB_ADDONS) {
      setProblem(`Choose at most ${MAX_EB_ADDONS} add-on covers.`);
      return;
    }
    // A name the master has is ticked as the master spells it.
    onChange([...value, fromMaster?.name ?? name]);
    setDraft('');
    setProblem(null);
  };

  return (
    <div className="grid gap-3">
      {listed.length + own.length > 0 ? (
        // The master's covers, then the case's own, all ticked the same way; unticking one of
        // the case's own removes it.
        <ul className="grid gap-2 sm:grid-cols-2" aria-label="Add-on covers">
          {[...listed, ...own].map((name, index) => {
            const id = `eb-addon-${key(name).replace(/[^a-z0-9]+/g, '-')}`;
            return (
              <li key={name} className="flex items-center gap-2">
                <Checkbox
                  id={id}
                  checked={chosen.has(key(name))}
                  disabled={disabled}
                  onCheckedChange={(checked) => toggle(name, checked === true)}
                />
                <Label htmlFor={id} className="font-normal flex items-baseline gap-1.5">
                  <span className="tabular text-xs text-muted-foreground">{index + 1}.</span>
                  <span>{name}</span>
                </Label>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">
          No add-on covers in the master for this product yet. Add the case’s own below, or an Admin
          adds them under Masters, Add-on Covers.
        </p>
      )}
      {disabled ? null : (
        <div className="grid gap-1">
          <div className="flex max-w-xl gap-2">
            <Input
              aria-label="Add an add-on cover of the case’s own"
              placeholder="Add an add-on cover, e.g. Lasik surgery"
              value={draft}
              maxLength={300}
              onChange={(event) => {
                setDraft(event.target.value);
                setProblem(null);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  add();
                }
              }}
            />
            <Button type="button" variant="outline" onClick={add} disabled={!draft.trim()}>
              <Plus aria-hidden="true" />
              Add
            </Button>
          </div>
          {problem ? (
            <p role="alert" className="text-xs text-destructive">
              {problem}
            </p>
          ) : null}
        </div>
      )}
    </div>
  );
}
