# Buttons, automations and forms

A **button** runs a list of steps when it is clicked: add a row to a database, change the current row, create a page,
open a page or a link, call a webhook. It can first open a **form**, whose answers the steps use. A form can also get a
**public link**, to collect answers from people without an account.

- In a page: type `/button` (`/bouton`). Its settings open from the gear next to it.
- In a database: add a column of type **Button**, then **Set up the button** in the column's menu. Each row has its
  button, and its steps can change that row.

Steps run on the server, in order, with the rights of the person clicking: a step that writes where they can't write
fails, and the button stops there, saying which step failed.

## Steps

| Step | What it does |
| --- | --- |
| Add a row to a database | A value per column (empty leaves the column empty), page content in Markdown, and optionally opens the row. |
| Change this row | For a button column, or a button in a row's page: the columns to change. |
| Create a page | Inside this page or another one, from a page template or not, with a title and content; optionally opens it. |
| Open a page or a link | A page of Nootion, or an address (`https://…`, or a variable such as `{{created.url}}`). |
| Call a webhook | Sends a POST request with JSON: the body you write, or by default the button, user, page, row, form answers and what the steps created. Home Assistant, n8n, Zapier… |

### Webhooks and the local network

A webhook only calls addresses on the internet. An address of the server's own network (`http://192.168.1.20:8123`,
`http://homeassistant.local`, `localhost`…) is refused, with a message saying so, unless an administrator ticks
**Administration › Security › Let button webhooks call the local network**. The button editor tells, under the
address, which applies on your server.

The reason: steps run on the server, so a webhook can reach what the server can reach. With the option on, anyone
who can edit a page can make the server send requests to devices of the local network. Turn it on for a family or
a team you trust; leave it off if people you don't fully trust have an account.

Redirections are followed (three at most) and checked the same way. The call must be answered within 10 seconds
with a 2xx status, or the step fails.

### Signed webhooks

Many services only accept a webhook they can check. Tick **Sign the request** in the step, and it carries the three
headers of [Standard Webhooks](https://www.standardwebhooks.com):

| Header | Value |
| --- | --- |
| `webhook-id` | A unique id for the request (`msg_…`). |
| `webhook-timestamp` | When it was sent, in seconds since 1970. |
| `webhook-signature` | `v1,` then the HMAC-SHA256, in base64, of `<webhook-id>.<webhook-timestamp>.<body>`. |

The key is the server's **signing secret** (`whsec_…`), which an administrator creates in **Administration ›
Security › Webhook signing secret**, and gives to the receiving services: the libraries of Standard Webhooks (and
Svix) check such requests with it. The secret is kept encrypted on the server and never sits in the button, whose
settings any reader of the page can see. A new secret replaces the old one, so the receivers have to be given it
again. A step that asks for a signature while the server has no secret fails instead of sending an unsigned request.

The timestamp lets receivers turn down a request replayed later (Standard Webhooks' libraries allow five minutes).

### Values

Each column takes a text, converted to its type: a number (`12,5`), `true`/`false` for a checkbox, a date
(`2026-11-15`, `{{today}}`, or in plain words: `tomorrow`, `next friday`, `in 3 days`), the name of an option for a
select (names separated by commas for a multi-select), `me`, a name or an email for a person, row ids for a relation.

### Variables

Texts may hold variables between double braces, inserted by clicking them under the settings:

| Variable | Value |
| --- | --- |
| `{{today}}`, `{{now}}` | The date (and time) of the person clicking. |
| `{{user}}`, `{{user.email}}`, `{{me}}` | Their name, email, and id (for person columns). |
| `{{page.title}}`, `{{page.url}}` | The page the button is in (for a button column: the row). |
| `{{page.content}}` | That page's content, in Markdown (for a page added: the new page's). |
| `{{row.title}}`, `{{row.<column>}}`, `{{row.id}}` | The current row's values, by column name. |
| `{{form.<field>}}` | An answer to the form, by field name. |
| `{{created.title}}`, `{{created.url}}`, `{{created.id}}` | The last page or row a step created. |

### Formulas

`{{= formula}}` is computed as a formula column of the row would be, with the same functions, columns, relations and
rollups (see the formula editor's help). For example, to repeat a task, an automation "when Status
becomes Done" with the steps:

- set **Due** to `{{= dateAdd(prop("Due"), 1, "weeks")}}`;
- set **Status** back to `To do`.

A formula that fails stops the steps with its message, listed in the automation's runs.

## Automations

A database's **automations** run the same steps by themselves: when a row is added, when a column changes, when a
date arrives, or **on a schedule** (every N days, weeks on some days, or months on a day, at a time in a time zone,
from a day and until an optional last one). Steps on a schedule act on no row: they add rows, create pages or call
webhooks, and may use formulas such as `{{= dateAdd(today(), 1, "weeks")}}`. A time missed while the server was off
still runs once, within a day.

### When a page is added

A page that isn't a database has automations too, in its **⋯ › Automations** menu, with one trigger: **a page is
added under this one**, whether it is created there, captured into the inbox (quick capture, sharing to the app, the
API or an assistant) or moved there. The steps act on the new page: `{{page.title}}`, `{{page.url}}` and
`{{page.content}}` give it, and a webhook without a body sends its content as `page.content`. They add rows, create
pages or call webhooks; there is no row to change.

Set on the inbox, it sends each new note elsewhere as soon as it is captured: to be summarised, tagged or filed by
another service. A page created in the interface sets it off at once, while it is still empty; a captured note
arrives with its text. The pages the automation's own steps create don't set it off again.

## Forms

Fields are text, long text, number, date, choice, checkbox or person, each possibly required. The form opens when the
button is clicked; its answers then fill the steps' `{{form.<field>}}`.

### Public link

In a page's button with a form, **Create a public link** gives an address (`/f/…`) anyone can open, without an account,
for instance to collect expenses or ideas from family members. Their answers run the button's **Add a row** and
**Call a webhook** steps with the rights of the person who made the link (the other steps don't run, and `{{user}}` and
`{{me}}` are empty). Answers are limited to 10 a minute from one address. Remove the link to close the form.

Under the address, **Ask for a password** and **Stops working** protect the form as they protect a page's public
link (see [EDITOR.md](EDITOR.md#public-links-password-and-end-date)): visitors type the password before they see the
fields, and after the end date the form says "This link has expired" and takes no more answers.

On a public form, the answers can go in a webhook's body or in its path (`https://example.com/hook/{{form.Name}}`),
but never choose the server called: a webhook whose host comes from an answer doesn't run. And when a webhook fails,
people without an account aren't told why.

Buttons show on public pages, without what they do, and do nothing there.
