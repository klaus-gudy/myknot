import { FileUp } from "lucide-react";
import { AddGuestsMenu } from "@/components/contributors/add-guests-menu";
import { PageHeading } from "@/components/event/page-heading";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatTime } from "@/lib/dates";
import { requireImportView } from "@/lib/event-context";
import { listImports } from "@/lib/imports";
import { can } from "@/lib/permissions";

// The page before stays until this one is ready: see components/event/page-area.tsx.
export const instant = false;

export default async function ImportsPage({ params }: PageProps<"/e/[slug]/imports">) {
  const { slug } = await params;
  const { event, me, importedById } = await requireImportView(slug);
  const seesAll = importedById === undefined;
  const canImport = can(me, "import_people");
  const { imports, total } = await listImports(event.id, importedById);

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageHeading title="Imports" description={seesAll ? "Lists that members imported." : "Lists you imported."} />
        {canImport && <AddGuestsMenu slug={event.slug} canAdd={false} groups={[]} canImport />}
      </div>

      {total === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-16 text-center">
            <div className="flex size-12 items-center justify-center rounded-full bg-muted">
              <FileUp className="size-6 text-muted-foreground" />
            </div>
            <h2 className="font-medium">No imports yet</h2>
            <p className="max-w-sm text-sm text-muted-foreground">
              {canImport
                ? "When you import a list or contacts, it shows here with how many people were added."
                : "When someone imports a list, it shows here."}
            </p>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>{seesAll ? "All imports" : "Your imports"}</CardTitle>
            <CardDescription>
              {total} {total === 1 ? "import" : "imports"}
              {imports.length < total && ` · the latest ${imports.length} are shown`}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Imported</TableHead>
                  {seesAll && <TableHead className="hidden sm:table-cell">By</TableHead>}
                  <TableHead className="text-right">Added</TableHead>
                  <TableHead className="hidden text-right sm:table-cell">Pledges filled in</TableHead>
                  <TableHead className="hidden text-right sm:table-cell">Updated</TableHead>
                  <TableHead className="text-right">Left out</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {imports.map((i) => (
                  <TableRow key={i.id}>
                    <TableCell className="whitespace-normal">
                      {formatTime(i.createdAt)}
                      {/* Without room for every column, the rest sits under the time. */}
                      <span className="block wrap-anywhere text-muted-foreground sm:hidden">
                        {[seesAll && `By ${i.by}`, i.filled > 0 && `${i.filled} pledges filled in`, i.updated > 0 && `${i.updated} updated`].filter(Boolean).join(" · ")}
                      </span>
                    </TableCell>
                    {seesAll && <TableCell className="hidden wrap-anywhere whitespace-normal sm:table-cell">{i.by}</TableCell>}
                    <TableCell className="text-right tabular-nums">{i.added}</TableCell>
                    <TableCell className="hidden text-right tabular-nums sm:table-cell">{i.filled}</TableCell>
                    <TableCell className="hidden text-right tabular-nums sm:table-cell">{i.updated}</TableCell>
                    <TableCell className="text-right text-muted-foreground tabular-nums">{i.left}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </>
  );
}
