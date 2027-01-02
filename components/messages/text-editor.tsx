"use client"

import { useRef, useState, useTransition } from "react"
import { Braces } from "lucide-react"
import { sendTestSms } from "@/app/actions/messages"
import { saveTemplateEmail, saveTemplateText } from "@/app/actions/templates"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { FieldError } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { GROUPS_FOR, type Audience } from "@/lib/messages/audiences"
import { MAX_EMAIL, MAX_TEXT, readPlaceholders, render, smsParts, subjectProblems, templateProblems } from "@/lib/messages/engine"
import { VARIABLES, exampleOf, exampleValues } from "@/lib/messages/variables"

/** One language of a template: its text, how it will read, and what it costs. The other language is saved apart. */
export function TextEditor({
  slug,
  templateKey,
  language,
  title,
  audience,
  body,
  version,
  original,
  missing,
  canEdit,
  canTest,
  email,
}: {
  slug: string
  templateKey: string
  language: "SW" | "EN"
  title: string
  audience: Audience
  body: string | null
  version: number
  /** Null for the event's own templates. */
  original: string | null
  /** Variables that are empty under Wedding details. */
  missing: string[]
  canEdit: boolean
  canTest: boolean
  /** Makes it the text of an email. `isOwn` is false while it still says what the SMS says. */
  email?: { subject: string; isOwn: boolean }
}) {
  const [text, setText] = useState(body ?? "")
  const [subject, setSubject] = useState(email?.subject ?? "")
  const [refused, setRefused] = useState<string[]>([])
  const [note, setNote] = useState<string>()
  const [picking, setPicking] = useState(false)
  const [pending, startTransition] = useTransition()
  const area = useRef<HTMLTextAreaElement>(null)

  const isChanged = text.trim() !== (body ?? "") || (email !== undefined && subject.trim() !== email.subject)
  const problems = [
    ...(email ? subjectProblems(subject, audience) : []),
    ...(text.trim() ? templateProblems(text, audience, email ? MAX_EMAIL : MAX_TEXT) : []),
  ]
  const example = problems.length === 0 ? render(text, exampleValues(language)).text : null
  const empty = readPlaceholders(`${subject}\n${text}`).placeholders.filter((p) => missing.includes(p.key) && !p.fallback)

  function insert(key: string) {
    const { selectionStart, selectionEnd } = area.current ?? { selectionStart: text.length, selectionEnd: text.length }
    const added = `{{${key}}}`
    setText(text.slice(0, selectionStart) + added + text.slice(selectionEnd))
    setPicking(false)
    // After the dialog closed and the text changed.
    setTimeout(() => {
      area.current?.focus()
      area.current?.setSelectionRange(selectionStart + added.length, selectionStart + added.length)
    }, 50)
  }

  const save = (next: string | null) =>
    startTransition(async () => {
      setNote(undefined)
      const refusal = await (email
        ? saveTemplateEmail(slug, templateKey, language, next === null ? null : { subject, body: next }, version)
        : saveTemplateText(slug, templateKey, language, next, version))
      setRefused(refusal?.problems ?? [])
    })

  return (
    <Card>
      <CardHeader className="flex items-center justify-between gap-2">
        <CardTitle>{title}</CardTitle>
        {canEdit && (
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => setPicking(true)}>
              <Braces />
              Add a variable
            </Button>
            <Button size="sm" disabled={pending || !isChanged || problems.length > 0 || !text.trim()} onClick={() => save(text)}>
              {pending ? "Saving…" : "Save"}
            </Button>
          </div>
        )}
      </CardHeader>
      <CardContent className="grid gap-4">
        {email && (
          <Input
            aria-label={`Subject in ${title}`}
            lang={language === "SW" ? "sw" : "en"}
            placeholder="Subject"
            value={subject}
            readOnly={!canEdit}
            onChange={(e) => {
              setSubject(e.target.value)
              setRefused([])
            }}
          />
        )}
        <Textarea
          ref={area}
          aria-label={`${email ? "Email" : "Text"} in ${title}`}
          lang={language === "SW" ? "sw" : "en"}
          rows={6}
          value={text}
          readOnly={!canEdit}
          aria-invalid={problems.length > 0 ? true : undefined}
          placeholder="No text yet. The other language is sent instead."
          onChange={(e) => {
            setText(e.target.value)
            setRefused([])
          }}
        />
        {[...new Set([...problems, ...refused])].map((problem) => (
          <FieldError key={problem} className="wrap-anywhere">
            {problem}
          </FieldError>
        ))}
        {example && (
          <div className="grid gap-1.5">
            <span className="text-xs text-muted-foreground">With made-up facts:</span>
            <p className="rounded-lg bg-muted p-3 text-sm wrap-anywhere whitespace-pre-line">{example}</p>
            {!email && (
              <span className="text-xs text-muted-foreground">
                About {smsParts(example)} SMS each ({example.length} characters)
              </span>
            )}
          </div>
        )}
        {empty.length > 0 && (
          <p className="text-sm text-muted-foreground wrap-anywhere">
            Not sent until this is filled in under Wedding details: {[...new Set(empty.map((p) => `{{${p.key}}}`))].join(", ")}
          </p>
        )}
        {note && (
          <p role="status" className="text-sm text-muted-foreground">
            {note}
          </p>
        )}
        {email && !email.isOwn && <p className="text-sm text-muted-foreground">The same as the SMS until you change it.</p>}
        {(canEdit || canTest) && (
          <div className="flex flex-wrap gap-2 empty:hidden">
            {canEdit && (email ? email.isOwn : original !== null && body !== original) && (
              <Button variant="outline" disabled={pending} onClick={() => save(null)}>
                {email ? "Back to the SMS text" : "Back to the original"}
              </Button>
            )}
            {canTest && body && !isChanged && (
              <Button
                variant="outline"
                disabled={pending}
                onClick={() =>
                  startTransition(async () => {
                    const done = await sendTestSms(slug, templateKey, language)
                    setNote("error" in done ? done.error : "A test is on its way to your own phone. It uses the event's SMS.")
                  })
                }
              >
                Send me a test
              </Button>
            )}
          </div>
        )}
      </CardContent>
      <Dialog open={picking} onOpenChange={setPicking}>
        <DialogContent className="sm:max-w-md">
          <VariablePicker audience={audience} language={language} missing={missing} onPick={insert} />
        </DialogContent>
      </Dialog>
    </Card>
  )
}

/** Every variable that fits the message, found by its name or what it means. */
function VariablePicker({
  audience,
  language,
  missing,
  onPick,
}: {
  audience: Audience
  language: "SW" | "EN"
  missing: string[]
  onPick: (key: string) => void
}) {
  const [search, setSearch] = useState("")
  const words = search.toLowerCase().split(/\s+/).filter(Boolean)
  const groups = GROUPS_FOR[audience]
    .map((name) => ({
      name,
      variables: VARIABLES.filter((v) => {
        const text = `${v.key} ${v.label} ${v.description}`.toLowerCase()
        return v.group === name && words.every((word) => text.includes(word))
      }),
    }))
    .filter((group) => group.variables.length > 0)

  return (
    <>
      <DialogHeader>
        <DialogTitle>Add a variable</DialogTitle>
        <DialogDescription>Each person gets their own value in its place.</DialogDescription>
      </DialogHeader>
      <Input
        type="search"
        aria-label="Search variables"
        placeholder="Search"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        autoFocus
      />
      <div className="-mx-2 max-h-[50dvh] overflow-y-auto">
        {groups.length === 0 && <p className="p-2 text-sm text-muted-foreground">Nothing matches.</p>}
        {groups.map(({ name, variables }) => (
          <section key={name} aria-label={name}>
            <h3 className="px-2 pt-3 pb-1 text-xs font-medium text-muted-foreground">{name}</h3>
            {variables.map((v) => (
              <button
                key={v.key}
                type="button"
                disabled={v.needs !== undefined}
                onClick={() => onPick(v.key)}
                className="grid w-full gap-0.5 rounded-md px-2 py-1.5 text-left text-sm outline-none hover:bg-muted focus-visible:bg-muted disabled:opacity-60 disabled:hover:bg-transparent"
              >
                <span className="flex items-baseline justify-between gap-3">
                  <span className="font-medium">{v.label}</span>
                  <span className="truncate text-xs text-muted-foreground">{exampleOf(v, language)}</span>
                </span>
                <span className="text-xs text-muted-foreground">
                  {v.needs ? `Can't be used yet: ${v.needs}` : v.description}
                  {missing.includes(v.key) && " (empty under Wedding details)"}
                </span>
              </button>
            ))}
          </section>
        ))}
      </div>
    </>
  )
}
