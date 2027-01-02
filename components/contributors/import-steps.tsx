"use client"

import { useRef, useState, useTransition, type ReactNode } from "react"
import { FileUp } from "lucide-react"
import {
  importContributors,
  previewImport,
  type ImportChoices,
  type ImportPreview,
  type ImportResult,
} from "@/app/actions/contributor-import"
import { Button } from "@/components/ui/button"
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Textarea } from "@/components/ui/textarea"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import { NativeSelect } from "@/components/native-select"
import { contactsToList, isContactsFile, readContactsFile } from "@/lib/contacts"
import type { Choice, Column, Layout } from "@/lib/contributor-import"
import { readExcel, type Sheet } from "@/lib/excel"

type Preview = Exclude<ImportPreview, { error: string }>
type Result = Exclude<ImportResult, { error: string }>
/** A list that is already there when the window opens, and what the server said about it. */
export type StartingList = { text: string; preview: ImportPreview }

/** More than the server reads, but little enough to send so that it can say so. */
const MAX_SENT = 500_000
/** Contacts files can hold photos. They are read here, and only names and numbers are sent. */
const MAX_CONTACTS_FILE = 50_000_000
const MAX_EXCEL_FILE = 10_000_000

const people = (count: number) => `${count} ${count === 1 ? "person" : "people"}`
const pledges = (count: number) => `${count} ${count === 1 ? "pledge" : "pledges"}`
const rowsText = (count: number) => `${count} ${count === 1 ? "row" : "rows"}`

/** Brings in a list: paste it or choose a file, look at the preview, then add. Goes inside a dialog. */
export function ImportSteps({ slug, start, onDone }: { slug: string; start?: StartingList; onDone: () => void }) {
  const [text, setText] = useState(start?.text ?? "")
  const [preview, setPreview] = useState<Preview | undefined>(start && "rows" in start.preview ? start.preview : undefined)
  const [result, setResult] = useState<Result>()
  // An Excel file can have several sheets. The one shown is in `text`.
  const [sheets, setSheets] = useState<Sheet[]>([])
  const [chosen, setChosen] = useState<ImportChoices>({})
  // Known once the list was looked at, even if it can't be used that way yet.
  const [columns, setColumns] = useState<Columns | undefined>(start && columnsOf(start.preview))
  const [error, setError] = useState<string | undefined>(
    start && "error" in start.preview ? start.preview.error : undefined
  )
  const [pending, startTransition] = useTransition()
  const file = useRef<HTMLInputElement>(null)

  function check(list: string, choices: ImportChoices = {}) {
    setChosen(choices)
    if (list.length > MAX_SENT) return setError("This list is too long. Import it in smaller parts.")
    startTransition(async () => {
      const next = await previewImport(slug, list, choices)
      setColumns(columnsOf(next))
      if ("error" in next) {
        setError(next.error)
        setPreview(undefined)
      } else {
        setError(undefined)
        setPreview(next)
      }
    })
  }

  async function readFile(chosen: File | undefined) {
    if (!chosen) return
    if (/\.(xls|ods|numbers)$/i.test(chosen.name)) {
      return setError("This file can't be read. Save it as .xlsx or CSV, or copy the rows and paste them here.")
    }
    const isContacts = /\.vcf$/i.test(chosen.name)
    const isExcel = /\.xlsx$/i.test(chosen.name)
    if (chosen.size > (isContacts ? MAX_CONTACTS_FILE : isExcel ? MAX_EXCEL_FILE : MAX_SENT)) {
      return setError("This file is too big. Import it in smaller parts.")
    }
    if (isExcel) {
      let found: Sheet[]
      try {
        found = await readExcel(chosen)
      } catch {
        return setError("This file can't be read. It may be damaged or have a password.")
      }
      if (found.length === 0) return setError("This file is empty.")
      setSheets(found)
      return showList(found[0].list)
    }
    let list = await chosen.text()
    if (isContacts || isContactsFile(list)) {
      const contacts = readContactsFile(list)
      if (contacts.length === 0) return setError("There are no contacts in this file.")
      list = contactsToList(contacts)
    }
    setSheets([])
    showList(list)
  }

  function showList(list: string) {
    setText(list)
    check(list)
  }

  function save() {
    startTransition(async () => {
      const next = await importContributors(slug, text, chosen)
      if ("error" in next) setError(next.error)
      else setResult(next)
    })
  }

  if (result) {
    const done = [
      result.added > 0 && `Added ${people(result.added)}`,
      result.filled > 0 && `${result.added > 0 ? "filled" : "Filled"} in ${pledges(result.filled)}`,
      result.updated > 0 && `${result.added + result.filled > 0 ? "updated" : "Updated"} ${people(result.updated)}`,
    ].filter(Boolean)
    return (
      <>
        <DialogHeader>
          <DialogTitle>{inOneLine(done) || "Nobody was added"}</DialogTitle>
          <DialogDescription>
            {result.left > 0
              ? `${rowsText(result.left)} left out. You can fix those in your list and import it again: people already added are skipped.`
              : "Everyone in your list is in."}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button onClick={onDone}>Done</Button>
        </DialogFooter>
      </>
    )
  }

  const layout = columns && (
    <LayoutFields
      {...columns}
      sheets={sheets}
      sheet={text}
      disabled={pending}
      onSheet={showList}
      // Other columns make other people, so what was chosen for duplicates no longer fits.
      onLayout={(next) => check(text, { layout: next })}
    />
  )

  if (preview) {
    return (
      <PreviewStep
        preview={preview}
        layout={layout}
        onChoose={(rows) => check(text, { ...chosen, rows: { ...chosen.rows, ...rows } })}
        error={error}
        pending={pending}
        onBack={() => {
          setError(undefined)
          setPreview(undefined)
        }}
        onSave={save}
      />
    )
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        check(text)
      }}
    >
      <DialogHeader>
        <DialogTitle>Import your list</DialogTitle>
        <DialogDescription>
          Copy the rows from Excel or Google Sheets and paste them here, or choose an Excel, CSV or contacts file.
          You&apos;ll see what will be added before anything is saved.
        </DialogDescription>
      </DialogHeader>
      <Field className="my-6" data-invalid={error ? true : undefined}>
        <FieldLabel htmlFor="import-list">Name, phone, pledge, group and email</FieldLabel>
        <Textarea
          id="import-list"
          rows={8}
          className="font-mono text-base whitespace-pre md:text-sm"
          placeholder={"Asha Juma, 0712 345 678, 50000\nBaraka Ali, 0713 000 111"}
          value={text}
          aria-invalid={error ? true : undefined}
          onChange={(event) => {
            setText(event.target.value)
            setSheets([])
            setColumns(undefined)
            setError(undefined)
          }}
        />
        <FieldDescription>
          Name, phone and pledge in that order, or any order with titles above them. Someone without a pledge needs a phone
          number. At most 500 people at a time.
        </FieldDescription>
        {error && <FieldError>{error}</FieldError>}
        {error && layout}
        <details className="text-sm text-muted-foreground">
          <summary className="w-fit cursor-pointer underline-offset-4 hover:underline">From your iPhone&apos;s contacts</summary>
          <p className="mt-1">
            In the Contacts app, open Lists, hold the list you want and choose Export. Save it to Files, then choose that
            file here. To bring in only some people, put them in a list of their own first.
          </p>
        </details>
      </Field>
      <DialogFooter>
        <input
          ref={file}
          type="file"
          accept=".xlsx,.csv,.tsv,.txt,.vcf,text/csv,text/vcard,text/x-vcard,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          aria-label="Excel, CSV or contacts file"
          className="hidden"
          onChange={(event) => {
            void readFile(event.target.files?.[0])
            // So that choosing the same file again, after fixing it, works.
            event.target.value = ""
          }}
        />
        <Button type="button" variant="outline" disabled={pending} onClick={() => file.current?.click()}>
          <FileUp />
          Choose a file
        </Button>
        <Button type="submit" disabled={pending || !text.trim()}>
          {pending ? "Checking…" : "Check the list"}
        </Button>
      </DialogFooter>
    </form>
  )
}

const RESULTS = {
  fix: { title: "Needs fixing", order: 0 },
  skip: { title: "Skipped", order: 1 },
  fill: { title: "Gets this pledge", order: 2 },
  update: { title: "Changes", order: 2 },
  add: { title: "Will be added", order: 3 },
}

const CHOICE_NAMES: Record<Choice, string> = {
  skip: "Leave out",
  fill: "Add the pledge",
  update: "Update them",
  add: "Add as a new person",
}

const inOneLine = (parts: (string | false)[]) =>
  parts.filter(Boolean).reduce<string>((line, part, i, all) => line + (i === 0 ? "" : i === all.length - 1 ? " and " : ", ") + part, "")

type Columns = { layout: Layout; labels: string[] }
const columnsOf = ({ layout, labels }: ImportPreview): Columns | undefined => (layout && labels ? { layout, labels } : undefined)

const COLUMN_NAMES: Record<Column, string> = { name: "Name", phone: "Phone", pledge: "Pledge", group: "Group", email: "Email" }

/** Which sheet and which columns are read, for a list that was understood wrongly. */
function LayoutFields({
  layout,
  labels,
  sheets,
  sheet,
  disabled,
  onSheet,
  onLayout,
}: Columns & {
  sheets: Sheet[]
  sheet: string
  disabled: boolean
  onSheet: (list: string) => void
  onLayout: (layout: Layout) => void
}) {
  return (
    <fieldset className="grid gap-3 rounded-lg border p-3 text-sm text-foreground" disabled={disabled}>
      <legend className="sr-only">Which column is what</legend>
      <div className="grid grid-cols-2 gap-3">
        {sheets.length > 1 && (
          <Label className="col-span-2 grid gap-1.5">
            Sheet
            <NativeSelect
              value={sheets.findIndex(({ list }) => list === sheet)}
              onChange={(event) => onSheet(sheets[Number(event.target.value)].list)}
            >
              {sheets.map(({ name }, i) => (
                <option key={name} value={i}>
                  {name}
                </option>
              ))}
            </NativeSelect>
          </Label>
        )}
        {(Object.keys(COLUMN_NAMES) as Column[]).map((column) => (
          <Label key={column} className="grid min-w-0 gap-1.5">
            {COLUMN_NAMES[column]}
            <NativeSelect
              value={layout.columns[column]}
              onChange={(event) =>
                onLayout({ ...layout, columns: { ...layout.columns, [column]: Number(event.target.value) } })
              }
            >
              <option value={-1}>Not in the list</option>
              {labels.map((label, i) => (
                <option key={label} value={i}>
                  {label}
                </option>
              ))}
            </NativeSelect>
          </Label>
        ))}
      </div>
      <Label className="gap-2 font-normal">
        <Checkbox checked={layout.hasTitles} onCheckedChange={(checked) => onLayout({ ...layout, hasTitles: checked })} />
        Titles stand above the columns
      </Label>
    </fieldset>
  )
}

function PreviewStep({
  preview,
  layout,
  error,
  pending,
  onChoose,
  onBack,
  onSave,
}: {
  preview: Preview
  /** Which column is what, to change it. */
  layout: ReactNode
  error?: string
  pending: boolean
  /** What happens with possible duplicates, by row. */
  onChoose: (rows: Record<number, Choice>) => void
  onBack: () => void
  onSave: () => void
}) {
  const count = (result: keyof typeof RESULTS) => preview.rows.filter((r) => r.result === result).length
  const adding = count("add")
  const filling = count("fill")
  const updating = count("update")
  const saving = adding + filling + updating
  const unsure = preview.rows.filter((r) => r.options.length > 0)
  const forAll = (["skip", "update", "add"] as const).filter((choice) => unsure.some((r) => r.options.includes(choice)))
  const pledged = preview.rows.filter((r) => r.list === "contributors").length
  // Rows that need attention first.
  const rows = preview.rows.toSorted((a, b) => RESULTS[a.result].order - RESULTS[b.result].order || a.row - b.row)

  return (
    <>
      <DialogHeader>
        <DialogTitle>
          {adding > 0
            ? `${people(adding)} will be added`
            : filling > 0
              ? `${pledges(filling)} will be filled in`
              : updating > 0
                ? `${people(updating)} will be updated`
                : "Nobody can be added"}
        </DialogTitle>
        <DialogDescription>
          {adding > pledged && `${adding - pledged} without a pledge to Guests. `}
          {pledged > 0 && `${pledged} with a pledge to Contributors. `}
          {filling > 0 && `${people(filling)} already on Guests or Contributors will get the pledge in your list. `}
          {updating > 0 && `${people(updating)} already there will change. `}
          {count("fix") > 0 && `${rowsText(count("fix"))} to fix. `}
          {count("skip") > 0 && `${rowsText(count("skip"))} skipped. `}
          {count("fix") + count("skip") > 0 && saving > 0 && "Those are left out. "}
          Nothing is saved yet.
          {preview.ignored.length > 0 && ` Columns not used: ${preview.ignored.join(", ")}.`}
        </DialogDescription>
      </DialogHeader>
      <details className="mt-2 text-sm">
        <summary className="w-fit cursor-pointer text-muted-foreground underline-offset-4 hover:underline">
          Is a column wrong?
        </summary>
        <div className="mt-2">{layout}</div>
      </details>
      {unsure.length > 1 && (
        <Label className="mt-2 flex flex-wrap items-center gap-2 font-normal">
          {unsure.length} may already be there:
          <NativeSelect
            className="w-auto"
            value=""
            disabled={pending}
            onChange={(event) => {
              const choice = event.target.value as Choice
              onChoose(Object.fromEntries(unsure.filter((r) => r.options.includes(choice)).map((r) => [r.row, choice])))
            }}
          >
            <option value="">Choose for each</option>
            {forAll.map((choice) => (
              <option key={choice} value={choice}>
                {CHOICE_NAMES[choice]}: all of them
              </option>
            ))}
          </NativeSelect>
        </Label>
      )}
      <div className="my-2 max-h-[50dvh] overflow-y-auto rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-0">Row</TableHead>
              <TableHead>Person</TableHead>
              <TableHead className="text-right">Pledge</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.row}>
                <TableCell className="align-top text-muted-foreground tabular-nums">{r.row}</TableCell>
                <TableCell className="wrap-anywhere whitespace-normal">
                  <span className="font-medium">{r.values.name || "—"}</span>
                  <span className="block text-muted-foreground tabular-nums">
                    {[r.values.phone || "No phone", r.values.email, r.values.group].filter(Boolean).join(" · ")}
                  </span>
                  {r.reason && (
                    <span className={r.result === "fix" ? "block text-destructive" : "block text-muted-foreground"}>
                      {RESULTS[r.result].title}: {r.reason}
                    </span>
                  )}
                  {r.options.length > 0 && (
                    <NativeSelect
                      className="mt-1 w-auto"
                      aria-label={`What to do with ${r.values.name}`}
                      value={r.result}
                      disabled={pending}
                      onChange={(event) => onChoose({ [r.row]: event.target.value as Choice })}
                    >
                      {r.options.map((choice) => (
                        <option key={choice} value={choice}>
                          {CHOICE_NAMES[choice]}
                        </option>
                      ))}
                    </NativeSelect>
                  )}
                </TableCell>
                <TableCell className="text-right align-top tabular-nums">
                  {r.values.pledge || <span className="text-muted-foreground">Not yet</span>}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {error && <FieldError>{error}</FieldError>}
      <DialogFooter>
        <Button variant="outline" disabled={pending} onClick={onBack}>
          Change the list
        </Button>
        {saving > 0 && (
          <Button disabled={pending} onClick={onSave}>
            {pending ? "Saving…" : adding > 0 && adding === saving ? `Add ${people(adding)}` : filling === saving ? `Add ${pledges(filling)}` : `Save ${people(saving)}`}
          </Button>
        )}
      </DialogFooter>
    </>
  )
}
