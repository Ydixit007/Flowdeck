"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import type { SignupGroup } from "@/lib/smol-signups";
import type { SmolSignups } from "@/server/smol";
import { Skeleton } from "@/components/ui/misc";
import { Panel, Select, num, pct, type useSmolFetch } from "@/components/smol/smol-ui";

/** Who joined in the period, where they first came from, and how many of them ever paid. */
export function SignupSources({ data, error, loading }: ReturnType<typeof useSmolFetch<SmolSignups>>) {
  const [group, setGroup] = React.useState<SignupGroup>("channel");
  const rows = data?.[group] ?? [];
  return (
    <Panel
      title="Signups by source"
      description="Stores created in the period · paid = ever bought a plan"
      actions={
        <Select value={group} onChange={(event) => setGroup(event.target.value as SignupGroup)} aria-label="Group signups by">
          <option value="channel">Channel</option>
          <option value="page">First page</option>
          <option value="campaign">Campaign</option>
        </Select>
      }
    >
      {error ? <p className="px-4 py-3 text-[12px] text-destructive">{error}</p> : null}
      {!data ? (
        error ? null : <Skeleton className="m-3 h-32" />
      ) : (
        <div className={cn("fd-scroll-thin max-h-[360px] overflow-auto transition-opacity", loading && "opacity-60")}>
          <table className="w-full text-[13px]">
            <thead className="text-left text-[12px] text-muted-foreground">
              <tr className="border-b border-border bg-surface-sunken/60">
                {["Source", "Signups", "Paid", "Paid %"].map((label, i) => (
                  <th key={label} className={cn("px-4 py-2 font-medium", i > 0 && "text-right")}>
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((row) => (
                <tr key={row.label}>
                  <td className="break-all px-4 py-2 font-medium">{row.label}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{num(row.signups)}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{num(row.paid)}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{pct(row.paid, row.signups)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length === 0 ? <p className="px-4 py-6 text-center text-[12px] text-muted-foreground">No signups in this period</p> : null}
        </div>
      )}
    </Panel>
  );
}
