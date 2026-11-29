## Application Base Browser
Translated, it means “Application Base Browser,” a lightweight “web shell” program built on Electron. Since Electron essentially runs a Chromium browser under the hood, its main function is to let you easily turn web pages into application‑like interfaces.

Pins the specified local/remote site to a single window; logically, local HTML files should behave the same way too, since Electron essentially runs a Chromium browser. Supports windowed/full-screen mode, a connection-failure splash screen, ESC exit, multi-monitor positioning, command-line diagnostic parameters, and more. Ideal for “pinning” internal systems, dashboards, presentation pages, and the like to a single screen for long-term operation.

## I. Why Build This Tool
> This section is just a rant; feel free to skip it if you're not in the mood.

It originated from two related matters:

As for the ability to change a website’s URL in the configuration file to turn any original site into an app, that’s purely a side effect; the original goal was simply to have DSH’s page automatically play an audio‑enabled startup video animation at launch, just to add a bit of flair.

Actually, I know that to turn a website into an app, you could just use Electron, but that still requires writing code. I can just modify a configuration file instead.

Finally, I’d like to mention that the solution and result for addressing autoplay audio in Chromium‑based browsers were quite unexpected. Initially, only muted videos played when the page loaded. Then, after accidentally pressing F5 to refresh the page, sound suddenly appeared. This led to the program’s solution: have the program press F5 for me—specifically, use Electron to trigger a refresh instead of sending a refresh command via a JavaScript script within the page. Since browser‑internal refresh commands aren’t considered user interaction, they don’t trigger rating calculations. By default, I’ve set it to refresh once, which is usually sufficient; you can also adjust the number of automatic refreshes in the settings: 0 means no automatic refreshing. If a particular site shouldn’t be refreshed arbitrarily, simply set this value to 0.

This approach merely aims to improve browser compatibility and earn extra points, thereby reducing the likelihood that autoplay animations will be blocked or muted. However, it cannot guarantee a 100% resolution.

---

## II. Environment Preparation
### 2.1 Version Baseline (Tested and Functional)
| Tools | Version |
|---|---|
| Node.js | v24.22.3 |
| npm | 11.19.1 |

As long as Node ≥ 18 and npm ≥ 9, it should generally work; the version set above is the one that was tested and verified during development of this repository.

### 2.2 Method A: Use the pre-installed Node version in the system (the simplest method)
If Node/npm is already properly installed on your computer, and node -v and npm -v correctly display the versions, then skip this section and proceed directly to Section 3: Configuring Domestic Registries.

### 2.3 Method B: Portable Green Edition (Does not modify the system; recommended)
If you don’t want to install Node on your system, or if you want to keep your environment clean, you can use a portable, “extract-and-use” version of Node. The agreed-upon directory structure is as follows (to be used with the batch file below):

```
Project root directory/
├─ node/            # The executable file directory for the green version of Node (node.exe is here)
├─ npm-cache/       # npm cache directory (automatically created)
├─ npm-global/      # npm global directory, including a. npmrc (automatically created)
├─ project/         # The source code of this project (packaging.json/main.exe, etc.) can be found here
└─ dev.bat          # The startup script below
```

Save the following content as dev.bat in your project’s root directory and run it by double-clicking: it will temporarily configure the PATH, cache, and global directories for Green Node only in this current command-line window; closing the window restores everything to its original state without affecting system environment variables.

```bat
@echo off

set BASE_DIR=%cd%\
set PATH=%BASE_DIR%node;%PATH%

set NPM_CONFIG_CACHE=%BASE_DIR%npm-cache
set NPM_CONFIG_PREFIX=%BASE_DIR%npm-global
set NPM_CONFIG_USERCONFIG=%BASE_DIR%npm-global\.npmrc

set PATH=%BASE_DIR%npm-global;%PATH%

cd /d %BASE_DIR%project

echo ========================================
echo  Node.js: %BASE_DIR%node
echo  npm cache: %BASE_DIR%npm-cache
echo  npm global: %BASE_DIR%npm-global
echo  Current directory: %CD%
echo ========================================
echo.

cmd /k
```

> Running dev.bat opens an environment-configured cmd window (staying in the project/ directory), and subsequent commands such as npm install / npm start are executed in this window.

---

## III. Domestic Resource Allocation
Going directly to the official sources in China can be very slow or even time out, so we provide two layers of mirrors: npm dependency mirrors and Electron binary mirrors. These two are independent of each other and both are required—many people only set up the npm mirror and end up getting stuck on downloading Electron.

### 3.1 npm dependency mirror (used for installing dependencies)
Temporarily effective only for the current window (recommended, does not pollute global configuration):

```bat
set NPM_CONFIG_REGISTRY=https://registry.npmmirror.com
```

Note: The common online practice of writing registry / disturl / electron_mirror, etc., into the global ~/.npmrc will trigger a bunch of npm warn Unknown user config ... warnings in the new version of npm (because the new npm no longer recognizes these custom keys). It is recommended to use the temporary environment variables mentioned above, or place a separate .npmrc file in the root directory of this project, rather than modifying the global one.

### 3.2 Electron binary image (most likely to freeze)
Electron’s executable isn’t part of the npm package; instead, it’s downloaded from another location by a script after installation. You must set the environment variable separately, otherwise the download will be extremely slow or fail. Run the following in the current window:

```bat
set ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/
set ELECTRON_BUILDER_BINARIES_MIRROR=https://npmmirror.com/mirrors/electron-builder-binaries/
set SASS_BINARY_SITE=https://npmmirror.com/mirrors/node-sass/
```

After setting up the above, run npm install again; both npm dependencies and Electron binaries will use domestic mirrors.

---

## IV. Operating Procedure
### 4.1 Method 1: Run directly from source code without compilation
In the properly configured window (in the project/ directory), run:

```bat
npm install
npm start
```

npm start actually runs electron .. When using diagnostic arguments, the arguments must be placed after -- (-- separates the npm part from the program part, which is passed to the application as-is):

```bat
npm start -- --help
npm start -- --version
npm start -- --list-displays
```

You can also run it directly without using npm:

```bat
npx electron . --help
```

#### Command-line diagnostic parameters

| Parameter | function |
|---|---|
| `--help` | List all command-line parameters and usage instructions |
| `--version` | Print program version, actual read config path, and merged valid configuration (most useful for troubleshooting "configuration not effective") |
| `--list-displays` | Print the comparison table of "program serial number/ID/home screen/position/resolution" for each monitor, and then exit. Fill in the * * serial number * * of the screen you want in the window. display of ` config. json ` |

> After unplugging and replugging in or replacing a monitor, the serial number in the program may change; simply run --list-displays again to verify.

### 4.2 Method 2: Compile and package into an executable for execution
Packaging command:

```bat
npm run build
```

> If there is no build script in package.json, you can temporarily use npx electron-builder.

The packaged output is located in the dist/ directory (whether it’s the portable or installer version depends on the build configuration in package.json).

In the packaged directory:

> Main program exe: double-click to run;
> 'config. json': In the same level directory of * * exe * *, you can directly modify it with Notepad. After making the changes * *, restart the program and it will take effect * *, without the need to repackage;
> (It was deliberately excluded from asar and placed next to exe for on-site modification);
> 'data/': The login status and other user data directories of this browser are also in the same level as exe

Post-packaging diagnostic parameters:

```bat
Application-Base-Browser.exe --help
Application-Base-Browser.exe --list-displays
```

#### Main configuration items (config.json)

| Parameter | Meaning |
|---|---|
| `url` | Site address to be opened |
| `window.mode` | `windowed`（Framed, default）/ `fullscreen` |
| `window.maximized` | `The window position and size that only 'windowed' takes effect (when 'maximized: true' is activated, it is temporarily covered by maximization, and when restored downwards, it returns to this size) |
| `window.x` / `window.y` / `window.width` / `window.height` | The window position and size that only 'windowed' takes effect (when 'maximized: true' is activated, it is temporarily covered by maximization, and when restored downwards, it returns to this size) |
| `window.display` | When full screen, which screen should be displayed (starting from 1; use '-- list displays' to check the sequence number) |
| `esc.enabled` / `esc.hintText` / `esc.armTimeout` | ESC exit related |
| `error.exitHint` | Exit guidance text on the error page |
| `features.autoplay` / `features.disableMediaRouter` / `features.contextMenu` | Auto play/screen mirroring/right-click menu switch |

Lines in the configuration file that begin with _xxxDescription are comments intended for readers and are automatically ignored when the program reads the file.
