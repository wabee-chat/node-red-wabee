# @wabee/node-red-wabee

Send WhatsApp messages from [Node-RED](https://nodered.org), and start flows when customers write to you. The nodes work with [Wabee](https://wabee.chat), a team inbox, campaigns and chatbots on the official WhatsApp Business API.

These are the official nodes, made by Wabee.

## Install

In Node-RED, open the menu, choose **Manage palette → Install**, and search for `wabee`. Or, in your Node-RED folder (usually `~/.node-red`):

```bash
npm install @wabee/node-red-wabee
```

You need Node-RED 3.1 or newer, Node.js 18 or newer, and a Wabee account with a connected WhatsApp number.

## Connect

1. In Wabee, open **Developers → API** and create a key. Owners and admins can do this.
2. In Node-RED, add a **wabee** node, click **+** next to **Account**, and paste the key. **Check the key** shows the workspace it belongs to.
3. Click **Deploy** once. After that, the nodes can show your templates, tags and team to pick from.

The key is kept with Node-RED's credentials. It isn't in flows you export.

## The nodes

### wabee

Choose what it does. Every box takes a fixed value or one from the message, the flow, an environment variable or a JSONata expression.

| | |
| --- | --- |
| Messages | Send a template, text, file, buttons, list or WhatsApp form. Get a message's status. |
| Contacts | Create or update, get, find or delete a contact. Remove a tag. |
| Chats | Get the latest messages. Assign, unassign, close or reopen a chat. |
| Campaigns | Start, get, list or cancel a campaign. |
| Sequences | Add a contact to a sequence, or remove them from it. |

To start with, the phone number comes from `msg.phone` and the text from `msg.payload`. Wabee's answer is in `msg.payload`; the rest of the message stays as it was.

If something goes wrong, a **catch** node gets Wabee's explanation in `msg.error.message` and the status in `msg.statusCode`. The node never tries again by itself, so nobody gets a message twice.

### wabee trigger

Starts a flow when something happens in Wabee: a new message, a message status, a form that was filled in, a chat that needs a reply, was assigned or closed, a new contact, an opt-out or opt-in, a clicked link, a finished campaign or sequence, or a template that was approved or rejected.

| | |
| --- | --- |
| `msg.payload` | What happened, such as `payload.text` and `payload.name` for a new message. [What each event holds](https://wabee.chat/developers/webhooks) |
| `msg.phone` | The customer's phone number. A wabee node behind this one answers them. |
| `msg.topic` | The event, such as `message.received`. |
| `msg.event` | Its `id`, `name`, time (`at`) and `workspaceId`. |

Wabee has to reach your Node-RED from the internet. Put its public `https://` address in the Wabee account in Node-RED. On your own computer, a tunnel works. Webhooks need the Growth plan or higher in Wabee.

When you deploy, the node adds its own webhook in Wabee, and it takes it away when you delete the node. The webhook's address holds a secret code, and events sent to any other address are refused. If your settings file has `httpNodeAuth`, Node-RED asks Wabee for a password and turns its events away.

## Good to know

- WhatsApp lets you write freely within 24 hours of the customer's last message. Outside that, send a template.
- People who opted out aren't sent anything. You get an error instead.
- To be sure one order sends one message, put the order number in **Send once key**.

## Examples

In Node-RED, open the menu, choose **Import → Examples → @wabee/node-red-wabee**:

- **Send a WhatsApp message**: click a button, get a message.
- **Answer customers with buttons**: a small menu that answers questions.
- **Order webhook to WhatsApp template**: your shop posts an order, the customer gets a confirmation.

## Help

[Wabee for developers](https://wabee.chat/developers) · hello@wabee.chat · [Changelog](CHANGELOG.md)

MIT licence.
