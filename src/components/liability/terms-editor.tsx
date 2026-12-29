'use client';

import { Plus, Trash2 } from 'lucide-react';
import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { CHANGED_CLASS, differs } from '@/lib/differs';
import { newRowId } from '@/lib/liability/api';
import { cn } from '@/lib/utils';
import { LIABILITY_STATUS_SUGGESTIONS } from '@/shared';

/** A deductible, coverage or exclusion line as edited: empty text for a blank value. */
export interface TermDraft {
  id: string;
  group: string | null;
  label: string;
  existing: string;
  proposed: string;
}

/** A line the case can take on: a default of the client's format, or an add-on master cover. */
export interface TermSuggestion {
  group: string | null;
  label: string;
  proposed: string | null;
}

const key = (label: string) => label.trim().toLowerCase();

/** The lines under their sub-headings, in the order they come. */
function grouped(rows: readonly TermDraft[]) {
  const groups: { group: string | null; rows: { row: TermDraft; index: number }[] }[] = [];
  rows.forEach((row, index) => {
    const last = groups[groups.length - 1];
    if (last && last.group === row.group) last.rows.push({ row, index });
    else groups.push({ group: row.group, rows: [{ row, index }] });
  });
  return groups;
}

/**
 * A list of deductibles, coverages or exclusions: each line with its Existing (renewals and roll
 * overs) and Proposed values, under the client format's sub-headings. Lines are edited, removed
 * and added on the go: a default taken off earlier, an add-on master cover ticked, or one typed
 * for this case alone.
 */
export function TermsEditor({
  noun,
  idPrefix,
  rows,
  onChange,
  disabled,
  withExisting,
  max,
  suggestions,
  masterAddons,
  newProposed = 'Required',
}: {
  /** "coverage", "deductible" or "exclusion", for the buttons and the boxes' names. */
  noun: string;
  idPrefix: string;
  rows: readonly TermDraft[];
  onChange: (rows: TermDraft[]) => void;
  disabled: boolean;
  withExisting: boolean;
  max: number;
  /** The client format's lines, offered again once removed. */
  suggestions: readonly TermSuggestion[];
  /** The product's active add-on master covers and the sub-heading they go under (coverages). */
  masterAddons?: { names: readonly string[]; group: string };
  /** The proposed value of a line typed for the case ("Required"; blank for an excess). */
  newProposed?: string | null;
}) {
  const listId = useId();
  const statusId = useId();
  const [label, setLabel] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const groups = [
    ...new Set(
      [...rows.map((row) => row.group), ...suggestions.map((item) => item.group)].filter(
        (group): group is string => group !== null,
      ),
    ),
  ];
  const [group, setGroup] = useState<string>('');
  const onCase = new Set(rows.map((row) => key(row.label)));
  const offered = suggestions.filter((item) => !onCase.has(key(item.label)));
  const set = (index: number, patch: Partial<TermDraft>) =>
    onChange(rows.map((row, at) => (at === index ? { ...row, ...patch } : row)));
  const append = (item: TermSuggestion) => {
    if (rows.length >= max) {
      setProblem(`Add at most ${max} lines.`);
      return false;
    }
    const line: TermDraft = {
      id: newRowId(idPrefix),
      group: item.group,
      label: item.label,
      existing: '',
      proposed: item.proposed ?? '',
    };
    // A line joins the end of its sub-heading, so the heading prints once.
    const after = rows.findLastIndex((row) => row.group === item.group);
    onChange(
      after === -1
        ? [...rows, line]
        : [...rows.slice(0, after + 1), line, ...rows.slice(after + 1)],
    );
    return true;
  };
  const add = () => {
    const text = label.trim();
    if (!text) return;
    if (onCase.has(key(text))) {
      setProblem(`${text} is already on the case.`);
      return;
    }
    // A default of the client's format comes back as it was; anything else is the case's own.
    const known = suggestions.find((item) => key(item.label) === key(text));
    if (append(known ?? { group: group || null, label: text, proposed: newProposed })) {
      setLabel('');
      setProblem(null);
    }
  };
  const columns = withExisting ? 5 : 4;

  return (
    <div className="grid gap-3">
      <datalist id={statusId}>
        {LIABILITY_STATUS_SUGGESTIONS.map((value) => (
          <option key={value} value={value} />
        ))}
      </datalist>
      {withExisting && rows.some((row) => differs(row.existing, row.proposed)) ? (
        <p className="text-xs text-muted-foreground">
          Shaded: the proposed value differs from the existing policy.
        </p>
      ) : null}
      <div className="overflow-x-auto rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10">S.No</TableHead>
              <TableHead className="min-w-72">Description</TableHead>
              {withExisting ? <TableHead className="min-w-40">Existing policy</TableHead> : null}
              <TableHead className="min-w-48">Proposed policy</TableHead>
              <TableHead className="w-12">
                <span className="sr-only">Remove</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={columns} className="text-center text-muted-foreground">
                  None. The documents leave the heading out.
                </TableCell>
              </TableRow>
            ) : (
              grouped(rows).flatMap(({ group: heading, rows: lines }, at) => [
                heading ? (
                  <TableRow key={`group-${at}`} className="bg-muted/50 hover:bg-muted/50">
                    <TableCell colSpan={columns} className="text-xs font-semibold text-primary">
                      {heading}
                    </TableCell>
                  </TableRow>
                ) : null,
                ...lines.map(({ row, index }) => (
                  <TableRow key={row.id}>
                    <TableCell className="align-top text-muted-foreground tabular">
                      {index + 1}
                    </TableCell>
                    <TableCell className="align-top">
                      <Textarea
                        aria-label={`${noun} ${index + 1}`}
                        rows={1}
                        className="min-h-9"
                        maxLength={600}
                        value={row.label}
                        disabled={disabled}
                        onChange={(event) => set(index, { label: event.target.value })}
                      />
                    </TableCell>
                    {withExisting ? (
                      <TableCell className="align-top">
                        <Input
                          aria-label={`${noun} ${index + 1}: existing policy`}
                          maxLength={300}
                          value={row.existing}
                          disabled={disabled}
                          onChange={(event) => set(index, { existing: event.target.value })}
                        />
                      </TableCell>
                    ) : null}
                    <TableCell className="align-top">
                      <Input
                        aria-label={`${noun} ${index + 1}: proposed`}
                        className={cn(
                          withExisting && differs(row.existing, row.proposed) && CHANGED_CLASS,
                        )}
                        list={statusId}
                        maxLength={300}
                        value={row.proposed}
                        disabled={disabled}
                        onChange={(event) => set(index, { proposed: event.target.value })}
                      />
                    </TableCell>
                    <TableCell className="align-top">
                      {disabled ? null : (
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          aria-label={`Remove ${noun} ${index + 1}`}
                          onClick={() => onChange(rows.filter((_other, at) => at !== index))}
                        >
                          <Trash2 aria-hidden="true" />
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                )),
              ])
            )}
          </TableBody>
        </Table>
      </div>

      {masterAddons && masterAddons.names.length > 0 ? (
        <fieldset className="grid gap-2 rounded-md border p-3">
          <legend className="px-1 text-sm font-medium">Add-on covers from the master</legend>
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {masterAddons.names.map((name) => {
              const id = `${idPrefix}-addon-${key(name).replace(/[^a-z0-9]+/g, '-')}`;
              return (
                <li key={name} className="flex items-center gap-2">
                  <Checkbox
                    id={id}
                    checked={onCase.has(key(name))}
                    disabled={disabled}
                    onCheckedChange={(checked) => {
                      if (checked === true) {
                        append({ group: masterAddons.group, label: name, proposed: 'Required' });
                      } else {
                        onChange(rows.filter((row) => key(row.label) !== key(name)));
                      }
                    }}
                  />
                  <Label htmlFor={id} className="font-normal">
                    {name}
                  </Label>
                </li>
              );
            })}
          </ul>
        </fieldset>
      ) : null}

      {disabled ? null : (
        <div className="grid gap-1">
          <datalist id={listId}>
            {offered.map((item) => (
              <option key={`${item.group}|${item.label}`} value={item.label} />
            ))}
          </datalist>
          <div className="flex flex-wrap items-end gap-2">
            <div className="grid min-w-72 flex-1 gap-1.5">
              <Label htmlFor={`${idPrefix}-add`}>Add a {noun}</Label>
              <Input
                id={`${idPrefix}-add`}
                list={listId}
                placeholder={
                  offered.length > 0
                    ? `Type a new ${noun} or pick one removed earlier`
                    : `Type a new ${noun}`
                }
                maxLength={600}
                value={label}
                onChange={(event) => {
                  setLabel(event.target.value);
                  setProblem(null);
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    add();
                  }
                }}
              />
            </div>
            {groups.length > 0 ? (
              <div className="grid min-w-48 gap-1.5">
                <Label htmlFor={`${idPrefix}-group`}>Under</Label>
                <NativeSelect
                  id={`${idPrefix}-group`}
                  value={group}
                  onChange={(event) => setGroup(event.target.value)}
                >
                  <option value="">No sub-heading</option>
                  {groups.map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </NativeSelect>
              </div>
            ) : null}
            <Button type="button" variant="outline" onClick={add} disabled={!label.trim()}>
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
