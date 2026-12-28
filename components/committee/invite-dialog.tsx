"use client"

import { useActionState, useState } from "react"
import { Check, Copy, MessageCircle, UserPlus } from "lucide-react"
import { createInvitation, type CreateInviteState } from "@/app/actions/invitations"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"

type RoleOption = { id: string; name: string }

export function InviteDialog({
  slug,
  eventName,
  roles,
  defaultRoleId,
}: {
  slug: string
  eventName: string
  roles: RoleOption[]
  defaultRoleId: string
}) {
  const [open, setOpen] = useState(false)
  // A fresh form (and action state) every time the dialog opens.
  const [formKey, setFormKey] = useState(0)

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) setFormKey((k) => k + 1)
      }}
    >
      <DialogTrigger render={<Button />}>
        <UserPlus />
        Invite member
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <InviteForm
          key={formKey}
          slug={slug}
          eventName={eventName}
          roles={roles}
          defaultRoleId={defaultRoleId}
          onDone={() => setOpen(false)}
        />
      </DialogContent>
    </Dialog>
  )
}

function InviteForm({
  slug,
  eventName,
  roles,
  defaultRoleId,
  onDone,
}: {
  slug: string
  eventName: string
  roles: RoleOption[]
  defaultRoleId: string
  onDone: () => void
}) {
  const [state, action, pending] = useActionState<CreateInviteState, FormData>(
    createInvitation.bind(null, slug),
    undefined
  )

  if (state?.status === "created") {
    return (
      <InviteLink
        eventName={eventName}
        token={state.token}
        phone={state.phone}
        phoneText={state.phoneText}
        roleName={state.roleName}
        replaced={state.replaced}
        onDone={onDone}
      />
    )
  }

  const items = roles.map((role) => ({ value: role.id, label: role.name }))

  return (
    <form action={action}>
      <DialogHeader>
        <DialogTitle>Invite a committee member</DialogTitle>
        <DialogDescription>
          You&apos;ll get a link to send them. It works for 7 days.
        </DialogDescription>
      </DialogHeader>
      <FieldGroup className="my-6">
        <Field data-invalid={state?.fieldErrors?.phone ? true : undefined}>
          <FieldLabel htmlFor="invite-phone">Phone number</FieldLabel>
          <Input
            id="invite-phone"
            name="phone"
            type="tel"
            placeholder="0712 345 678"
            defaultValue={state?.phone}
            aria-invalid={state?.fieldErrors?.phone ? true : undefined}
            autoFocus
            required
          />
          <FieldDescription>They&apos;ll sign in with this number to accept.</FieldDescription>
          {state?.fieldErrors?.phone && <FieldError>{state.fieldErrors.phone}</FieldError>}
        </Field>
        <Field data-invalid={state?.fieldErrors?.roleId ? true : undefined}>
          <FieldLabel htmlFor="invite-role">Role</FieldLabel>
          <Select name="roleId" items={items} defaultValue={state?.roleId ?? defaultRoleId}>
            <SelectTrigger id="invite-role" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {items.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {state?.fieldErrors?.roleId && <FieldError>{state.fieldErrors.roleId}</FieldError>}
        </Field>
      </FieldGroup>
      <DialogFooter>
        <Button type="submit" disabled={pending}>
          {pending ? "Creating link…" : "Create invite link"}
        </Button>
      </DialogFooter>
    </form>
  )
}

function InviteLink({
  eventName,
  token,
  phone,
  phoneText,
  roleName,
  replaced,
  onDone,
}: {
  eventName: string
  token: string
  phone: string
  phoneText: string
  roleName: string
  replaced?: string
  onDone: () => void
}) {
  const [copied, setCopied] = useState(false)
  const link = `${window.location.origin}/invite/${token}`
  const message = `You're invited to join "${eventName}" on myknot as ${roleName}. Open this link to accept: ${link}`
  const whatsapp = `https://wa.me/${phone.replace(/\D/g, "")}?text=${encodeURIComponent(message)}`

  async function copy() {
    await navigator.clipboard.writeText(link)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Invite link ready</DialogTitle>
        <DialogDescription>
          Send this link to {phoneText}. They&apos;ll join as {roleName}. It can&apos;t be shown again, so
          share it now.
          {replaced && ` It replaces the invite from ${replaced}, whose link no longer works.`}
        </DialogDescription>
      </DialogHeader>
      <div className="my-6 flex gap-2">
        <Input readOnly value={link} aria-label="Invite link" onFocus={(e) => e.currentTarget.select()} />
        <Button type="button" variant="outline" size="icon" onClick={copy} aria-label="Copy link">
          {copied ? <Check /> : <Copy />}
        </Button>
      </div>
      <DialogFooter>
        <a href={whatsapp} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "outline" })}>
          <MessageCircle />
          Send on WhatsApp
        </a>
        <Button type="button" onClick={onDone}>
          Done
        </Button>
      </DialogFooter>
    </>
  )
}
