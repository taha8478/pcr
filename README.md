# PCR — Private Chat Room

**A browser-based, serverless private chat application built around WebRTC Direct Mesh.**

PCR is a lightweight chat environment for small groups. It runs as a static website: there is no application backend, central chat server, or media relay. After the initial room connection is established, participants exchange supported data directly with one another over WebRTC DataChannels.

> **Direct Mesh · IPv6-only · Manual bootstrap · Static hosting**

## Highlights

- **Desktop-style host interface** — create chat windows, arrange them on a desktop-like workspace, use the dock and overview, and restore saved layouts.
- **Private rooms** — Host and Peer roles, nicknames, bios, room topics, and participant lists.
- **Direct-mesh communication** — participants establish peer-to-peer links; the Host coordinates room control and mesh signaling but is not a relay for normal chat traffic.
- **Messaging** — room chat, peer-to-peer direct messages, replies, message editing and deletion, reactions, and typing indicators.
- **Voice features** — recorded voice messages and one-to-one live voice calls.
- **File sharing** — direct transfers with progress feedback, cancellation, integrity verification, and bounded concurrent transfers.
- **Manual room bootstrap** — invite, reply, and confirmation codes, with optional QR generation/scanning and copy/paste support.
- **Privacy and security** — WebRTC transport encryption, application-level encryption for text messages, Host identity fingerprints, and optional encrypted local chat history.
- **Customization** — English and Persian interface text, themes, accent colors, and display preferences.
- **Diagnostics** — IPv6/network checks, connection and bootstrap diagnostics, and permission reporting.

## Architecture

PCR has two pages:

| Page | Purpose |
|---|---|
| `index.html` | Host desktop: launcher, floating chat windows, dock, overview, window management, and shortcuts |
| `chat.html` | The chat application opened inside each floating window using an iframe; it can also be opened directly |

The Host creates a room and coordinates membership, identity, roles, moderation, and signaling. Once participants are in the room, PCR establishes direct WebRTC links between participants. Chat messages, direct messages, files, voice messages, typing state, and reactions use the mesh data plane rather than passing through the Host.

```text
                    HOST
          room control + coordination
                     |
             initial room bootstrap
                     |
          +----------+----------+
          |                     |
        Peer A  <------------> Peer B
          |       direct        |
          |       WebRTC        |
          +----------+----------+
                     |
                   Peer C
```

The Host remains part of the room and manages its control plane. It does not forward ordinary peer-to-peer data-plane traffic between other participants.

## Networking requirements

PCR currently uses **IPv6-only WebRTC connections**.

- No STUN or TURN servers are configured (`iceServers` is empty).
- No external signaling service or chat backend is used.
- Public IPv6 addresses can support connections across networks, provided both networks allow the traffic.
- Unique Local Addresses (ULA, commonly beginning with `fd`) are generally useful only when devices can reach one another on the same local network.
- IPv4-only networks are not supported.
- There is no TURN/relay fallback if a direct path cannot be established.

Firewalls, VPNs, router configuration, ISP support, and Wi-Fi client isolation can prevent a direct connection.

### Check your connection

Use `/nettest` in the chat on **both devices**. PCR reports the IPv6 candidates available to that browser:

- **Public IPv6:** potentially usable across networks.
- **ULA (`fd…`):** generally limited to the same local network.
- **mDNS (`.local`):** the browser is hiding the local address. Granting microphone permission and running `/nettest` again may expose a usable address.
- **No usable IPv6:** enable IPv6 on the network/router or use a network that provides it.

The microphone permission used for address discovery is requested through the browser. When PCR obtains a stream for this check, it immediately stops its audio tracks; it does not record audio.

## Getting started

### Requirements

- A modern browser with WebRTC and Web Crypto support.
- A working IPv6 path between participants.
- HTTPS, `localhost`, or a supported local-file secure context for browser APIs that require a secure context.
- Microphone permission for voice messages, live voice calls, and (on some browsers) revealing local network addresses.
- Camera permission only if you choose to scan a QR code.

### Run locally

Download or clone the repository:

```bash
git clone https://github.com/taha8478/PCR.git
cd PCR
```

Start a local web server:

```bash
python -m http.server 8080
```

Then open:

```text
http://localhost:8080/
```

On Windows, you can run `start.bat` from the project directory. It starts the same Python HTTP server on port `8080` and opens the local page in your browser. Python must be installed and available on `PATH`.

Do not open `index.html` by double-clicking it; serve the project over HTTP or HTTPS so the browser APIs and page resources work as expected.

### Static hosting

PCR does not require a build step or package installation. Upload the **entire project directory**, preserving its folder structure, to a static host such as GitHub Pages or Cloudflare Pages.

The CSS, JavaScript, and asset paths are relative to the project root. Do not upload only `index.html` or `chat.html`.

### Create or join a room

1. Open the project at its local or hosted URL.
2. In the Host desktop, create a new chat window.
3. Choose **Create room as Host** and set a nickname and any optional room details.
4. Share the generated invite code with the participant using a separate channel.
5. The participant chooses **Join as Peer** and enters or scans the invite code.
6. The Peer sends the generated reply code back to the Host.
7. The Host verifies the reply and returns a confirmation code.
8. The Peer applies the confirmation code to finish the initial connection.
9. Once the Host and Peer are connected, PCR uses the established connection to coordinate direct mesh links with other room participants.

QR is optional. Invite, reply, and confirmation codes can always be copied and pasted.

## Commands

PCR includes an IRC-style command interface. Enter `/help` in the chat to display the command help built into the running version.

| Command | Description |
|---|---|
| `/help` | Show command help |
| `/nick <name>` | Change nickname |
| `/bio [text]` | Set or clear your bio |
| `/users`, `/names`, `/who` | List room participants |
| `/whois <user>` | Show participant details |
| `/me <action>` | Send an action message |
| `/msg <user> <message>` / `/query <user> <message>` | Send a direct message |
| `/ignore <user>` / `/unignore <user>` | Ignore or unignore a participant |
| `/away [message]` | Set or clear away status |
| `/ping` | Check responsiveness |
| `/topic [text]` | View or change the room topic (Host only for changes) |
| `/invite <user>` | Invite a participant |
| `/kick <user> [reason]` / `/ban <user>` | Remove or ban a participant (Host only) |
| `/unban <user>` | Remove a ban (Host only) |
| `/op <user>` / `/deop <user>` | Grant or remove operator status (Host only) |
| `/voice <user>` / `/devoice <user>` | Grant or remove voice status (Host only) |
| `/status` | Show room and connection status |
| `/version` | Show version information |
| `/time` | Show the current time |
| `/motd` | Show the message of the day |
| `/export` | Export available chat messages to a text file |
| `/search <term>` | Search messages currently available in the chat |
| `/history` | Manage local chat history |
| `/call <user>` | Start a one-to-one voice call |
| `/answer`, `/decline`, `/hangup` | Manage a voice call |
| `/mute`, `/unmute` | Mute or unmute notification sound |
| `/security` | Display security information |
| `/network` | Show network information |
| `/bootstrap` | Show bootstrap diagnostics |
| `/nettest` | Check local IPv6 candidates |
| `/perms [ask]` | Report browser permissions; `ask` requests available permissions |
| `/autopaste on\|off` | Enable or disable automatic pasting of connection codes |
| `/delay <0-120>` | Set the Host's connection delay for the next answer |
| `/ipv6 [address]` | View or set the manual IPv6 address |
| `/lang` | Change language |
| `/theme` / `/accent` | Adjust appearance |
| `/clear` | Clear the visible chat |
| `/reload` | Reload the chat window |
| `/cycle`, `/quit`, `/part`, `/leave` | Leave or restart the current room/session |
| `/room` | Show room information |
| `/echo <text>` | Display a local test message |
| `/connect` | Retry pending connection checks |
| `/rejoin` | Rejoin the room |

The application may expose additional options through its interface and `/help`. Host-only commands reject use by Peers.

## Security and privacy

PCR uses browser-native cryptographic and networking APIs. The implementation includes:

- **Transport encryption:** WebRTC DataChannels use DTLS.
- **Room text encryption:** room-wide text messages use a shared room key with AES-256-GCM. The Host distributes and holds this key, so the Host can read room-wide messages.
- **Peer-to-peer direct messages:** messages between two Peers use a pairwise key derived with ECDH (P-256), HKDF-SHA-256, and AES-GCM. The Host coordinates signaling but is not in the direct-message data path and does not hold the pairwise key.
- **Host identity:** the Host uses a persistent ECDSA P-256 identity. Peers remember a Host key on first contact (trust on first use); compare the displayed fingerprint through a separate trusted channel when identity verification is important.
- **Files and voice:** file data and voice-message payloads travel directly over WebRTC and rely on WebRTC transport encryption; they do not use the same application-level message-encryption layer as text.
- **Local history:** when enabled, chat history is encrypted before being stored in the browser.

PCR has not undergone an independent security audit. Direct peer-to-peer connections can expose network information, including IP addresses, to other participants. Treat room codes and identity fingerprints carefully, and only connect with people you trust.

## Troubleshooting

### A participant cannot connect

- Run `/nettest` on both devices.
- Confirm that both sides have a usable IPv6 address and that the network permits direct inbound/outbound connectivity.
- Check that the invite, reply, and confirmation codes were copied completely and exchanged in the correct order.
- Review `/bootstrap`, `/network`, and `/status`.
- Check firewall, VPN, router, and Wi-Fi client-isolation settings.
- If a mesh link between existing participants fails, check whether both participants can establish a direct IPv6 path.

### It works on the same Wi-Fi but not across networks

A ULA address is normally reachable only within the local network. Cross-network connections require usable public IPv6 connectivity on both sides. PCR does not fall back to IPv4 or a TURN relay.

### Voice features are unavailable

Check browser support, microphone permission, and whether the page is running in a secure context. For live calls, both participants also need a direct network path.

### QR scanning is unavailable

QR scanning depends on browser support and camera permission. Use copy/paste for the signaling codes instead.

### A file transfer fails

Check the file-size limit shown by the application, make sure the relevant peer connection is still active, and try a smaller file. PCR limits concurrent transfers and applies backpressure to avoid unbounded buffering.

## Technical overview

| Item | Current implementation |
|---|---|
| Application | Static multi-file HTML/CSS/JavaScript |
| Host page | `index.html` |
| Chat page | `chat.html` |
| Network architecture | WebRTC Direct Mesh |
| IP support | IPv6 only |
| ICE servers | None; no STUN or TURN |
| Initial signaling | Manual invite, reply, and confirmation codes |
| Mesh signaling | Relayed through the Host's control connection |
| Application protocol | Version 4 |
| Signaling format | Version 5 |
| Mesh signaling protocol | Version 1 |
| Maximum text message length | 2,000 characters |
| Maximum file size | 32 MB |
| Concurrent file transfers | Up to 4 |
| File integrity | SHA-256 verification |
| Local chat history | Up to 500 records |

File-size limits may be reduced by the application depending on the number of participants. The UI is the source of truth for the active limit.

Protocol versions can change during development. Participants should use compatible copies of PCR.

## Project structure

```text
PCR/
├── index.html
├── chat.html
├── start.bat
├── README.md
├── assets/
│   ├── icons/
│   └── images/
├── css/
│   ├── shared/
│   ├── host/
│   └── chat/
└── js/
    ├── shared/
    ├── host/
    │   ├── core/
    │   ├── windows/
    │   ├── bridge/
    │   ├── ui/
    │   └── audio/
    └── chat/
        ├── core/
        ├── network/
        ├── crypto/
        ├── qr/
        ├── ui/
        ├── messaging/
        ├── files/
        ├── media/
        ├── features/
        ├── notifications/
        ├── diagnostics/
        ├── history/
        ├── commands/
        ├── wiring/
        ├── startup/
        └── extras/
```

The JavaScript files are loaded in a deliberate order from `index.html` and `chat.html`. The chat scripts share a global scope, so keep dependency order in mind when adding or moving scripts. CSS files are also loaded in a deliberate sequence: later numbered layers may override earlier rules.

## Development notes

PCR is maintained by **taha8478** and has been developed with assistance from AI tools.

## License

PCR is released under the [MIT License](LICENSE.txt).

## Author

**taha8478** · [GitHub](https://github.com/taha8478)
