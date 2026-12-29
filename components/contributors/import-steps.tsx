"use client"

import { useRef, useState, useTransition } from "react"
import { FileUp } from "lucide-react"
import {
  importContributors,
  previewImport,
  type ImportPreview,
  type ImportResult,
} from "@/app/actions/contributor-import"
import { Button } from "@/components/ui/button"
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Textarea } from "@/components/ui/textarea"
import { contactsToList, isContactsFile, readContactsFile } from "@/lib/contacts"

type Preview = Exclude<ImportPreview, { error: string }>
type Result = Exclude<ImportResult, { error: string }>
/** A list that is already there when the window opens, and what the server said about it. */
export type StartingList = { text: string; preview: ImportPreview }

/** More than the server reads, but little enough to send so that it can say so. */
const MAX_SENT = 500_000
/** Contacts files can hold photos. They are read here, and only names and numbers are sent. */
const MAX_CONTACTS_FILE = 50_000_000

const people = (count: number) => `${count} ${count === 1 ? "person" : "people"}`
const pledges = (count: number) => `${count} ${count === 1 ? "pledge" : "pledges"}`
const rowsText = (count: number) => `${count} ${count === 1 ? "row" : "rows"}`

/** Brings in a list: paste it or choose a file, look at the preview, then add. Goes inside a dialog. */
export function ImportSteps({ slug, start, onDone }: { slug: string; start?: StartingList; onDone: () => void }) {
  const [text, setText] = useState(start?.text ?? "")
  const [preview, setPreview] = useState<Preview | undefined>(start && "rows" in start.preview ? start.preview : undefined)
  const [result, setResult] = useState<Result>()
  const [error, setError] = useState<string | undefined>(
    start && "error" in start.preview ? start.preview.error : undefined
  )
  const [pending, startTransition] = useTransition()
  const file = useRef<HTMLInputElement>(null)

  function check(list: string) {
    if (list.length > MAX_SENT) return setError("This list is too long. Import it in smaller parts.")
    startTransition(async () => {
      const next = await previewImport(slug, list)
      if ("error" in next) setError(next.error)
      else {
        setError(undefined)
        setPreview(next)
      }
    })
  }

  async function readFile(chosen: File | undefined) {
    if (!chosen) return
    if (/\.(xlsx?|ods|numbers)$/i.test(chosen.name)) {
      return setError("This file can't be read. Open it, copy the rows and paste them here, or save it as CSV.")
    }
    const isContacts = /\.vcf$/i.test(chosen.name)
    if (chosen.size > (isContacts ? MAX_CONTACTS_FILE : MAX_SENT)) {
      return setError("This file is too big. Import it in smaller parts.")
    }
    let list = await chosen.text()
    if (isContacts || isContactsFile(list)) {
      const contacts = readContactsFile(list)
      if (contacts.length === 0) return setError("There are no contacts in this file.")
      list = contactsToList(contacts)
    }
    setText(list)
    check(list)
  }

  function save() {
    startTransition(async () => {
      const next = await importContributors(slug, text)
      if ("error" in next) setError(next.error)
      else setResult(next)
    })
  }

  if (result) {
    const done = [
      result.added > 0 && `Added ${people(result.added)}`,
      result.filled > 0 && `${result.added > 0 ? "filled" : "Filled"} in ${pledges(result.filled)}`,
    ].filter(Boolean)
    return (
      <>
        <DialogHeader>
          <DialogTitle>{done.join(" and ") || "Nobody was added"}</DialogTitle>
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

  if (preview) {
    return (
      <PreviewStep
        preview={preview}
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
          Copy the rows from Excel or Google Sheets and paste them here, or choose a CSV or contacts file.
          You&apos;ll see what will be added before anything is saved.
        </DialogDescription>
      </DialogHeader>
      <Field className="my-6" data-invalid={error ? true : undefined}>
        <FieldLabel htmlFor="import-list">Name, phone and pledge</FieldLabel>
        <Textarea
          id="import-list"
          rows={8}
          className="font-mono text-base whitespace-pre md:text-sm"
          placeholder={"Asha Juma, 0712 345 678, 50000\nBaraka Ali, 0713 000 111"}
          value={text}
          aria-invalid={error ? true : undefined}
          onChange={(event) => {
            setText(event.target.value)
            setError(undefined)
          }}
        />
        <FieldDescription>
          In that order, or with the titles Name, Phone and Pledge above them. Someone without a pledge needs a phone
          number. At most 500 people at a time.
        </FieldDescription>
        {error && <FieldError>{error}</FieldError>}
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
          accept=".csv,.tsv,.txt,.vcf,text/csv,text/vcard,text/x-vcard"
          aria-label="CSV or contacts file"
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
  add: { title: "Will be added", order: 3 },
}

function PreviewStep({
  preview,
  error,
  pending,
  onBack,
  onSave,
}: {
  preview: Preview
  error?: string
  pending: boolean
  onBack: () => void
  onSave: () => void
}) {
  const count = (result: keyof typeof RESULTS) => preview.rows.filter((r) => r.result === result).length
  const adding = count("add")
  const filling = count("fill")
  const saving = adding + filling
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
              : "Nobody can be added"}
        </DialogTitle>
        <DialogDescription>
          {adding > pledged && `${adding - pledged} without a pledge to Guests. `}
          {pledged > 0 && `${pledged} with a pledge to Contributors. `}
          {filling > 0 && `${people(filling)} already on Guests or Contributors will get the pledge in your list. `}
          {count("fix") > 0 && `${rowsText(count("fix"))} to fix. `}
          {count("skip") > 0 && `${rowsText(count("skip"))} skipped. `}
          {count("fix") + count("skip") > 0 && saving > 0 && "Those are left out. "}
          Nothing is saved yet.
          {preview.ignored.length > 0 && ` Columns not used: ${preview.ignored.join(", ")}.`}
        </DialogDescription>
      </DialogHeader>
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
                  <span className="block text-muted-foreground tabular-nums">{r.values.phone || "No phone"}</span>
                  {r.reason && (
                    <span className={r.result === "fix" ? "block text-destructive" : "block text-muted-foreground"}>
                      {RESULTS[r.result].title}: {r.reason}
                    </span>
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
            {pending ? "Saving…" : adding > 0 ? `Add ${people(adding)}` : `Add ${pledges(filling)}`}
          </Button>
        )}
      </DialogFooter>
    </>
  )
}
