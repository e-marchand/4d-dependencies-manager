# 4D Dependencies Manager

A Visual Studio Code extension to manage dependencies for 4D projects.

![4D Dependencies Manager screenshot](https://github.com/e-marchand/4d-dependencies-manager/blob/main/Screenshot.png?raw=true)

## Install

Download [release](https://github.com/mesopelagique/4d-dependencies-manager/releases) then

> code --install-extension 4d-dependencies-manager-x.y.z.vsix

## Features

This extension provides a comprehensive view for 4D project dependencies:

- **Dependency Tree View**: Displays all dependencies from `dependencies.json` in a dedicated sidebar
- **GitHub Support**: Handles dependencies defined with `"github": "organization/repository"`
- **Quick Actions**:
  - **Show in Finder**: Opens the dependency folder in macOS Finder
  - **Open in VS Code**: Opens the dependency in a new VS Code window
  - **Add to Workspace**: Adds the dependency to your current workspace (if not already present)
  - **Open on GitHub**: Open GitHub URL in browser if any

## How It Works

### Dependency Resolution

1. **Base Configuration**: The extension reads `dependencies.json` in your 4D project directory
2. **Environment Overrides**: Searches for `environment4d.json` (in current project or parent directories) and merges attribute overrides
3. **Path Resolution**:
   - Uses explicit `path` attribute if defined in dependencies.json or environment4d.json
   - Falls back to `path` from `dependencies-lock.json` if available
   - For GitHub dependencies without explicit paths: location is determined by parent directory of `environment4d.json`
   - If no `environment4d.json` exists: defaults to parent directory of the current project
4. **Status Display**: Shows load success/failure status from `dependencies-lock.json`

### File Locations

- `dependencies.json`: In your 4D project root (same level as .4DProject file)
- `environment4d.json`: In project root or any parent directory (first found is used)
- `dependencies-lock.json`: In `{project}/userPreferences.{systemusername}/` folder

## Requirements

- VS Code 1.105.0 or higher
- macOS (for "Show in Finder" functionality)
- A 4D project with `dependencies.json`

## Usage

1. Open a folder containing a 4D project (with a `.4DProject` file and `dependencies.json`)
2. The "4D Dependencies" icon will appear in the Activity Bar
3. Click to view all dependencies with their status
4. Right-click on any dependency to access actions:
   - Show in Finder
   - Open in VS Code
   - Add to Workspace
5. Use the refresh button in the view title to reload dependencies

## Known Issues

- "Show in Finder" only works on macOS
- Extension activates when a `.4DProject` file is detected in the workspace (normal)

