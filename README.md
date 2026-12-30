# LazyRoom

A photo editor for Windows that you talk to. Say what you want, such as "make the heron stand out" or "a little warmer", and it moves the editing sliders for you. The AI runs on your own PC, so your photos stay there.

![LazyRoom with a heron photo, the sliders on the left and the chat on the right](docs/lazyroom.png)

## What it does

- **Edits by request.** Type what you want, or dictate it with Windows + H. It tells you what it changed.
- **Leaves you in control.** Every change is a normal slider you can move, undo or reset.
- **Covers the basics.** Light, colour, crop, sharpening, vignette and a mixer for single colours.
- **Treats subject and background separately.** It places a soft oval on the subject, so the background can go darker, calmer or blurrier.
- **Keeps several chats.** Each has its own photo, edit and messages, and they are still there next time.
- **Saves a JPEG copy.** Your original file is never changed.

<img src="docs/colour-mixer.png" alt="The colour mixer, where each slider track shows the colour it changes" width="272">

## What you need

- Windows 10 or 11, 64-bit
- [Ollama](https://ollama.com/download), a free program that runs AI on your computer
- About 7 GB of free disk space for the AI model
- A graphics card with 8 GB of memory or more is a sensible starting point. LazyRoom was built and tested on a 12 GB NVIDIA RTX 2060, where an answer usually takes about 7 seconds. Nothing smaller has been tested.

The sliders, crop and saving work without Ollama.

## Install

1. Install [Ollama](https://ollama.com/download).
2. Download `LazyRoom-Setup` from the [Releases page](../../releases) and open it.
3. In LazyRoom, click **Assistant**, then **Download**. This gets the AI model, once.
4. Click **Open photo** and say what you want.

The installer is not signed, so Windows may show "Windows protected your PC". Choose **More info**, then **Run anyway**, if you trust this page.

Installing a newer version, or uninstalling, keeps your chats.

## Things to try

- Give me a good starting edit
- Crop it for Instagram, keep the whole bird
- The white feathers are too bright
- Less green in the grass
- κάν’ το λίγο πιο ζεστό

## Limits

- The AI makes mistakes, and sometimes describes an edit wrongly. Check the photo; **Undo** always works.
- It cannot remove objects, retouch, or follow an exact outline.
- It opens JPEG, PNG and WebP, not RAW or HEIC.
- Photos are edited and saved at up to 4096 pixels on the long side.

## Privacy

Photos and requests go only to Ollama on the same computer. The editor page is blocked from the internet. The internet is used to download the AI model, and to open the Ollama website if you click that button.

## For developers

You need [Node.js](https://nodejs.org) 22.12 or newer.

```
cd desktop
npm install
npm start           # run the app
npm test            # automated test with a pretend Ollama, no AI model needed
npm run installer   # build the Windows installer into desktop/dist
```

| Path | What it is |
| --- | --- |
| `editor/index.html` | The editor page: interface, sliders and the WebGL2 photo engine |
| `desktop/main.js` | Window, menus, saving, and everything to do with Ollama |
| `desktop/preload.js` | The only bridge between the page and `main.js` |
| `desktop/shim.js` | Connects the editor page to the desktop app |
| `desktop/build-page.js` | Builds `desktop/page/` from `editor/`. Never edit `page/` by hand |
| `desktop/test/run.js` | The automated test |

The model is Qwen 3.5 9B, set by `MODEL` in `desktop/main.js`. The page runs with context isolation and sandboxing on, Node integration off, and a strict content security policy.

## Credits

- AI model: [Qwen 3.5](https://ollama.com/library/qwen3.5), run by [Ollama](https://ollama.com)
- Built with [Electron](https://www.electronjs.org), set in [IBM Plex Sans](https://github.com/IBM/plex)
- Interface redesigned with [unslop](https://github.com/heydamir/unslop) by Damir Sokolovsky ([@heydamir](https://x.com/heydamir)), CC BY 4.0
