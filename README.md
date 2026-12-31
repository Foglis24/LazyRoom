# LazyRoom

A photo editor for Windows and Linux that you talk to. Say what you want, such as "make the heron stand out" or "a little warmer", and it moves the editing sliders for you. The AI runs on your own PC, so your photos stay there.

![LazyRoom comparing a heron photo before and after, the sliders on the left and the chat on the right](docs/lazyroom.png)

## What it does

- **Edits by request.** Type what you want, or on Windows dictate it with Windows + H. It tells you what it changed.
- **Leaves you in control.** Every change is a normal slider you can move or reset. The arrows at the top left go back and forward through your changes, like in a browser.
- **Covers the basics.** Light, colour, crop, sharpening, dehaze, noise reduction, vignette, a histogram and a mixer for single colours.
- **Finds the exact outline of the subject.** The background can go darker, calmer or blurrier without touching the bird.
- **Compares before and after.** Press **Compare** and drag the line across the photo: the original is on the left, your edit on the right.
- **Enlarges with AI, if you want.** Under **AI upscaling**, choose 2× or 4×, then save. Good for small photos and tight crops. It is off by default.
- **Has masks.** Subject, background, brush, linear and radial gradients, bright areas and dark areas, up to eight at once, each with its own sliders. The assistant uses them too: try "darken the sky".
- **Opens camera RAW files.** Canon, Nikon, Sony, Fujifilm, OM System and Olympus, Panasonic, Pentax, Leica and Samsung have been tried. The photo starts with the look of the camera's own preview, and **Highlights** can bring back detail in feathers or snow that looks pure white.
- **Zooms.** Turn the mouse wheel over the photo. Hold Space and drag to move around.
- **Keeps several chats.** Each has its own photo, edit and messages, and they are still there next time.
- **Saves a JPEG copy.** Your original file is never changed.

<img src="docs/colour-mixer.png" alt="The colour mixer, where each slider track shows the colour it changes" width="272">

![A subject mask shown in red, following the outline of the heron](docs/masks.png)

## What you need

- Windows 10 or 11, 64-bit, or CachyOS or another Arch-based Linux, 64-bit
- 16 GB of memory is sensible
- About 8 GB of free disk space, mostly for the AI model
- A graphics card with 8 GB of memory or more is a sensible starting point. LazyRoom was built and tested on a 12 GB NVIDIA RTX 2060, where an answer usually takes about 5 seconds and the first one after opening takes longer. Nothing smaller has been tested, and neither has a PC without a graphics card, where it would be very slow.

The sliders, masks, crop and saving work without the AI model.

## Install on Windows

1. Download `LazyRoom-Setup` from the [Releases page](../../releases) and open it.
2. In LazyRoom, click **Assistant**, then **Download**. This gets the AI model, once. If it is interrupted, press **Download** again and it carries on.
3. Click **Open photo** and say what you want.

The installer is not signed, so Windows may show "Windows protected your PC". Choose **More info**, then **Run anyway**, if you trust this page.

## Install on Arch Linux

1. Download `LazyRoom-1.5.2-x86_64.pkg.tar.xz` from the [Releases page](../../releases).
2. Open a terminal and run:
   ```
   sudo pacman -U ~/Downloads/LazyRoom-1.5.2-x86_64.pkg.tar.xz
   ```
3. Open **LazyRoom** from the application menu, click **Assistant**, then **Download**.

The graphics card is used through Vulkan, so its normal driver must be installed. CachyOS usually does that for you. **Speak** and **Read aloud** are Windows only.

To remove it: `sudo pacman -R lazyroom`. The AI model stays in `~/.local/share/lazyroom`; delete that folder to get the 7 GB back.

This version was tested on CachyOS running inside Windows, not yet on a PC that runs CachyOS itself. Lite has been.

## LazyRoom Lite, for computers with little memory

Lite is the same editor for Windows, CachyOS and other Arch-based Linux, made for computers with 4 to 8 GB of memory and no strong graphics card. It installs next to the normal version, with its own chats.

**On Windows:** download `LazyRoom-Lite-Setup-1.5.2.exe` from the [Releases page](../../releases) and open it. There is no AI model to download. Windows may show the same warning as for the normal version.

**On CachyOS or Arch Linux:**

1. Download `LazyRoom-Lite-1.5.2-x86_64.pkg.tar.xz` from the [Releases page](../../releases).
2. Open a terminal and run:
   ```
   sudo pacman -U ~/Downloads/LazyRoom-Lite-1.5.2-x86_64.pkg.tar.xz
   ```
3. Open **LazyRoom Lite** from the application menu. There is no AI model to download.

| | LazyRoom | LazyRoom Lite |
| --- | --- | --- |
| Understands requests | With an AI model that looks at your photo | By their words, in English and Greek. It does not look at the content of the photo |
| Download after installing | About 7 GB | Nothing |
| Disk space | About 8 GB | About 520 MB on Windows, 410 MB on Linux |
| Largest side while editing | 4096 pixels | 2560 pixels |
| Outline of the subject | Finer | Lighter model, a little less exact at thin parts |
| Sliders, masks, RAW, compare, AI upscaling | Yes | Yes, with a lower size limit for upscaling |

Lite is best at short, direct requests, such as "darken the sky", "a bit less" or "λίγο πιο ζεστό". About 4 out of 5 requests it had never seen before were understood. Most others get "I did not understand that", and nothing changes.

In a test limited to 1.5 GB of memory and two processor cores, it opened a 36-megapixel RAW photo, found the outline and enlarged a crop, using at most about 1.3 GB. That was CachyOS inside Windows on a faster PC, so a real laptop will take longer. Lite has since been used on a CachyOS laptop with 4 GB of memory, where it works well. On Windows the same kind of work used up to about 1.5 GB. Windows itself needs more memory than Linux, so with 4 GB close other programs first; 8 GB is more comfortable. It has not been tried on a Windows PC that small. To remove it on Linux: `sudo pacman -R lazyroom-lite`. On Windows, uninstall it like any program; the normal version is not affected.

## Good to know

If you already have `qwen3.5:9b` in Ollama, LazyRoom uses those files and there is nothing to download. Ollama itself does not need to run.

Installing a newer version keeps everything. Uninstalling on Windows removes the AI model and keeps your chats.

## Things to try

- Give me a good starting edit
- Crop it for Instagram, keep the whole bird
- The white feathers are too bright
- Less green in the grass
- Make the sky darker
- Brighten only the dark areas
- κάν’ το λίγο πιο ζεστό

## Limits

- The AI makes mistakes, and sometimes describes an edit wrongly. Check the photo; the back arrow always works.
- It cannot remove objects or retouch.
- The outline can miss fine details, or pick the wrong subject in a busy photo. **Paint** and **Erase** on the mask fix that.
- When you ask for "the sky", the assistant uses a soft gradient from the top. It does not find the real edge of the sky.
- It opens JPEG, PNG, WebP, AVIF, BMP, GIF (as a still picture) and most camera RAW files, but not HEIC or TIFF. Very new cameras may not work yet. A RAW photo takes about 3 to 6 seconds to open.
- Edits are saved as JPEG only.
- Photos are edited and saved at up to 4096 pixels on the long side, or larger with AI upscaling.
- AI upscaling makes a photo sharper by guessing fine detail. It cannot bring back what the camera did not catch, and noise can get sharper too.

## Privacy

Photos and requests go only to the AI engine inside LazyRoom, on the same computer. The editor page is blocked from the internet. The internet is used once, to download the AI model from Hugging Face.

## For developers

You need [Node.js](https://nodejs.org) 22.12 or newer.

```
cd desktop
npm install
npm start           # run the app
npm test            # automated test with a pretend AI engine; uses the real outline and upscaling models
npm run installer   # on Windows: build the installer into desktop/dist
npm run package:linux   # on Arch or CachyOS: build the package into desktop/dist
npm run installer:lite  # on Windows: build the LazyRoom Lite installer
npm run package:lite    # on Linux: build the LazyRoom Lite package; test it with: npm test -- --lite
```

The first of these also downloads the outline models (115 MB, and 88 MB for Lite), the upscaling model (5 MB) and the AI engine (30 MB), and checks them.

| Path | What it is |
| --- | --- |
| `editor/index.html` | The editor page: interface, sliders and the WebGL2 photo engine |
| `desktop/main.js` | Window, menus, saving, the AI model download and the AI engine |
| `desktop/cutout.js` | Finds the outline of the subject, in a process of its own |
| `desktop/upscale.js` | Enlarges photos, in a process of its own |
| `desktop/raw.js` | Opens RAW photos, in a process of its own |
| `desktop/lite.js` | How LazyRoom Lite understands requests, without an AI model |
| `desktop/lite.config.js` | How the LazyRoom Lite package differs |
| `desktop/get-files.js` | Downloads the outline and upscaling models and the AI engine |
| `desktop/installer.nsh` | Removes the AI model when LazyRoom is uninstalled |
| `desktop/preload.js` | The only bridge between the page and `main.js` |
| `desktop/shim.js` | Connects the editor page to the desktop app |
| `desktop/build-page.js` | Builds `desktop/page/` from `editor/`. Never edit `page/` by hand |
| `desktop/test/run.js` | The automated test |

The model is Qwen 3.5 9B, set by `FILES` in `desktop/main.js`. The page runs with context isolation and sandboxing on, Node integration off, and a strict content security policy.

## Licence

LazyRoom is free to use, change and share under the [MIT licence](LICENSE). The parts made by others keep their own licences; the texts are in [`desktop/licenses`](desktop/licenses).

## Credits

- AI model: [Qwen 3.5 9B](https://huggingface.co/Qwen/Qwen3.5-9B) (Apache 2.0), in the [GGUF version by Unsloth](https://huggingface.co/unsloth/Qwen3.5-9B-GGUF), run by [llama.cpp](https://github.com/ggml-org/llama.cpp) (MIT)
- Outline model: [BiRefNet lite](https://huggingface.co/ZhengPeng7/BiRefNet_lite) (MIT), in the [ONNX version](https://huggingface.co/onnx-community/BiRefNet_lite-ONNX), run by [ONNX Runtime](https://onnxruntime.ai) (MIT)
- Outline model in Lite: [IS-Net](https://github.com/xuebinqin/DIS) (Apache 2.0), in an [ONNX version](https://huggingface.co/Ko033/isnet-general-use-onnx)
- Upscaling model: [Real-ESRGAN](https://github.com/xinntao/Real-ESRGAN) general v3 (BSD 3-Clause, text in `desktop/licenses`), in an [ONNX version](https://huggingface.co/thisismert/real-esrgan-onnx)
- RAW photos: [LibRaw](https://www.libraw.org) (LGPL 2.1, text in `desktop/licenses`), through [libraw-wasm](https://github.com/ybouane/LibRaw-Wasm) (ISC)
- Built with [Electron](https://www.electronjs.org), set in [IBM Plex Sans](https://github.com/IBM/plex)
- Interface redesigned with [unslop](https://github.com/heydamir/unslop) by Damir Sokolovsky ([@heydamir](https://x.com/heydamir)), CC BY 4.0
