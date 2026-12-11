# AI assistant

The **AI assistant** plugin adds an "AI" menu to the bar shown over selected text: **Summarise**, **Translate to…**,
**Improve the writing**, **Continue** and **Ask…**. The answer is written in a panel right under the passage, as it
comes, and is put in the page only with a click.

![The summary of a paragraph, written under it, with "Insert below", "Replace", "Try again" and "Discard"](screenshots/ai-assistant.png)

A round **✨** button at the bottom right of pages also opens a chat about the page you are reading: "Summarise this
page", "What is left to do?", a draft to add… Each answer can be inserted in the page with a click. With
**Everything**, the chat answers about all the pages you can read, and cites them.

It is off by default and works with the administrator's own key (Anthropic, OpenAI, Mistral) or with a model running
on your own network (Ollama, or a server compatible with OpenAI's API such as LM Studio or vLLM).

## Turning it on

In **Administration › Plugins › AI assistant**:

| Setting | |
|---|---|
| Service | Anthropic (Claude), OpenAI or a compatible server, Mistral AI, or Ollama. Other services with your own key (DeepSeek, OpenRouter, Groq…) work as "OpenAI, or a compatible server": see below. |
| API key | The service's key, kept encrypted on the server (with `APP_SECRET`) and never shown again. Not needed for Ollama. |
| Model | Empty for the default: `claude-opus-5-5` (Anthropic), `gpt-5-mini` (OpenAI), `mistral-small-latest` (Mistral), `llama3.2` (Ollama). Any model of the service can be typed. |
| Address of the model | Ollama: its address, `http://localhost:11434` when empty (in Docker, the address of the machine running Ollama, e.g. `http://192.168.1.20:11434` or `http://host.docker.internal:11434`). OpenAI: the address of a compatible server (`http://192.168.1.20:1234/v1`), empty for OpenAI itself. |
| Requests per person per day | 0 for no limit. The count starts again at midnight, server time, and survives a restart. |
| Guests may use it too | Off by default: only members, not people invited from outside on a page. |
| Questions on everything one can read | On by default: adds **Everything** to the chat (see below). Off, the chat is about the open page only. |
| Search by meaning | Off by default (by words only). Ollama, OpenAI (or a compatible server), Mistral AI or Voyage AI: finds passages that say the same thing in other words. |
| Model, address and API key for the search by meaning | Empty for the defaults: `nomic-embed-text` (Ollama), `text-embedding-3-small` (OpenAI), `mistral-embed` (Mistral), `voyage-4` (Voyage); the address and key of the model above when it is the same service. |

### Other services: DeepSeek, OpenRouter, Groq…

Services whose API follows OpenAI's work with **OpenAI, or a compatible server**, their address and your key:

| Service | Address of the model | Model (example) |
|---|---|---|
| DeepSeek | `https://api.deepseek.com/v1` | `deepseek-chat` |
| OpenRouter | `https://openrouter.ai/api/v1` | `deepseek/deepseek-chat`, `anthropic/claude-sonnet-5-5`… |
| Groq | `https://api.groq.com/openai/v1` | `llama-3.3-70b-versatile` |
| LM Studio (on your network) | `http://192.168.1.20:1234/v1` | the model loaded |

Changing a setting takes effect at once; pages already open pick up the menu's new note when reloaded.

## Using it

Select some text in a page you may edit, then open **✨ AI** in the bar over the selection (on a phone, the ✨ button
of the bar above the keyboard):

- **Summarise**: a few sentences, or a short list, in the language of the passage.
- **Translate to…**: asks for the language (the last one is remembered), keeps the formatting.
- **Improve the writing**: spelling, grammar and clearer sentences, same meaning and tone.
- **Continue**: one or two paragraphs that follow the passage.
- **Ask…**: a question about the passage ("Which dates are mentioned?").

While the answer is written, **Stop** ends it. Then, depending on the action:

- **Replace** puts the answer in place of the passage (the main button for translations and improved writing);
- **Insert below** adds it under the passage (the main button for summaries and answers);
- **Insert** adds a continuation right after the passage;
- **Try again** asks again, **Discard** (or Escape) closes the panel and leaves the page as it was.

### The chat of the page

The **✨** button at the bottom right of a page (hidden on a phone while typing, when the editing bar is shown)
opens a chat beside the page, or over it on a phone. Suggestions start it ("Summarise this page", "What is left to
do?", "Suggest a plan for this page", "Write a conclusion"), or type any question; Enter sends it, Shift+Enter
starts a new line. Under each answer, **Insert in the page** adds it below the cursor (at the end of the page when
the cursor was never put in it) and **Copy** copies it. The conversation stays while the app is open, per page;
**New conversation** starts again. People who may only read a page can chat about it, without inserting.

![The chat beside a page, with two questions and their answers, "Insert in the page" and "Copy"](screenshots/ai-assistant-chat.png)

### Questions on everything you can read

At the top of the chat, **Everything** (instead of **This page**) asks about all the pages, databases and rows you may
read, in every space: "Which tasks are still open?", "What did we decide about the budget?", "Where is the
contract with Dupont?". The assistant looks for the passages that answer the question, sends only those with it, and
the answer cites the pages it comes from with numbers, **[1]**, **[2]**, listed under it as **Sources**: a click opens
the page, and the chat stays open beside it, the conversation going on. A follow-up question ("and the second one?")
is looked for with the question before it. Inserted in a page, the numbers become links to the pages.

![The chat about everything: an answer citing two pages, and the sources under it](screenshots/ai-assistant-ask.png)

How the passages are found:

- **By words**, always: the server keeps an index of the pages' text and the values of database rows, cut into
  passages of about 1,200 characters. It is built in the background when the plugin starts, follows each change
  within seconds, and stays in the plugin's folder (`/data/plugin-data/assistant/knowledge.json`).
- **By meaning**, when a service is chosen in **Search by meaning**: each passage also gets a vector of its meaning
  (embeddings), so that "When will the roof be repaired?" finds "the roofer replaces the tiles in March". Ollama keeps
  everything on your network (`ollama pull nomic-embed-text`, or `bge-m3` for many languages); with a service outside
  it, the text of **every page** is sent to that service to be indexed, in the background, which is why it is off by
  default. Changing the service or its model computes the vectors again. The chat says how many pages are indexed,
  and to administrators, when the service fails.
- **Rights**: the pages are checked at each question, as for the search. A passage of a page you may not read (or no
  longer may, or that is in the trash) is never sent, and its title is never shown. When nothing is found, the
  assistant says so without asking the model.

Lists, headings, bold and links of the answer become real blocks of the page. Ctrl+Z takes back an insertion. Other
people editing the page at the same time see nothing until the answer is accepted.

## What is sent, and where

- Nothing leaves the server without a click on an entry of the menu (and, for a translation or a question, on
  "Translate" or "Send").
- From the chat about everything, the passages found (14,000 characters at most) and their pages' titles are sent with
  the question, and the conversation; with a service for the search by meaning, the text of every page is sent to it
  once to be indexed, and each question to be compared.
- From the selection menu, only the selected passage is sent (30,000 characters at most), with the instruction of
  the entry chosen: not the rest of the page, its title or who wrote it. From the chat, the page's title and text
  (its first 30,000 characters, the chat says when it is cut) are sent with the conversation, at each question.
- The menu and the panel say where the text goes: "The selected text is sent to Anthropic (claude-opus-5-5)", or
  "to the model at nas.local:11434" for a local one.
- Requests go from the server, not from the browser: the key never reaches the browser. The server reaches the
  service's own address only; the address of the model is the one address allowed on your local network.
- With Anthropic, `claude-opus-5-5` and other recent models answer at a low effort (short writing tasks), and when a
  model declines a request, the service may hand it to another model instead of stopping (the panel says when the
  request was declined).
- Usage is counted per person and per day, never the texts. The service's own rules about the data it receives
  apply (see its terms).

For an outside assistant that reads and writes pages by itself, see the MCP server: [MCP.md](MCP.md).

## For developers

The plugin is built on hooks that any plugin can use: entries in the menu of a selection, with a panel under the
passage (`registerSelectionMenu`), a round button at the bottom right of pages opening a panel beside them
(`registerPagePanel`), and routes that send their answer as it is written (`nootion.stream`, read with
`nootion.fetch`). See [PLUGINS.md](PLUGINS.md#entries-in-the-menu-of-a-selection).
