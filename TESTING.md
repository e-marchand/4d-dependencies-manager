# Testing the 4D Dependencies Manager Extension

## 4D Project Architecture

A 4D project has the following structure:

```
ProjectName/
├── ProjectName.4DProject (in Project/ subfolder)
├── environment4d.json (optional, in root)
├── Project/
│   ├── ProjectName.4DProject
│   └── Sources/
│       ├── dependencies.json (DEPENDENCIES ARE DEFINED HERE)
│       ├── folders.json
│       ├── settings.4DSettings
│       ├── Classes/
│       └── Methods/
├── Resources/
│   └── (component folders can be here)
├── userPreferences.{username}/
│   └── dependencies-lock.json (LOCK FILE IS HERE)
└── Settings/
```

## Test Setup

### Real Example: LanguageObject Project

Location: `/Users/eric/git/tests/LanguageObject`

### 1. dependencies.json (in Project/Sources/)

```json
{
  "version": 2100,
  "dependencies": {
    "2_ComponentA": {},
    "1_ComponentB": {}
  }
}
```

**Note:** The `dependencies` object is nested inside a parent object with a `version` field.

### 2. environment4d.json (in project root - optional)

```json
{
  "dependencies": {
    "1_ComponentB": "Resources/1_ComponentB.4dbase/",
    "2_ComponentA": "Resources/2_ComponentA.4dbase/"
  }
}
```

**Note:** Dependencies are nested under a `dependencies` key, and paths can be relative.

### 3. dependencies-lock.json (in userPreferences.{username}/)

```json
{
  "version": 2120,
  "dependencies": {
    "1_ComponentB": {
      "loaded": true,
      "found": true,
      "path": "Macintosh HD:Users:eric:git:tests:LanguageObject:Resources:1_ComponentB.4dbase:"
    },
    "2_ComponentA": {
      "dependencies": {
        "1_ComponentB": {}
      },
      "loaded": true,
      "found": true,
      "path": "Macintosh HD:Users:eric:git:tests:LanguageObject:Resources:2_ComponentA.4dbase:"
    }
  }
}
```

**Note:** 
- Dependencies are nested under a `dependencies` key
- Paths use macOS HFS format (colon-separated)
- Status uses `loaded` and `found` fields (not `success`)
- Dependencies can have nested dependencies

## Running the Extension

1. Open this project folder in VS Code
2. Press `F5` to launch the Extension Development Host
3. In the new window, open your test 4D project folder (e.g., `/Users/eric/git/tests/LanguageObject`)
4. The "4D Dependencies" view should appear in the activity bar
5. Click on it to see your dependencies listed with status icons

## Debugging

Check the Output panel for logs:
1. Open **View > Output** (or `Cmd+Shift+U`)
2. Select **"4D Dependencies Manager"** from the dropdown
3. You'll see detailed logs about:
   - Project detection
   - File paths being searched
   - Dependencies being loaded
   - Any errors encountered

## What to Test

- ✅ Dependencies list appears
- ✅ Status icons show correctly (green checkmark for loaded, red warning for failed)
- ✅ Paths are correctly resolved (HFS format converted to POSIX)
- ✅ Right-click context menu works:
  - Show in Finder
  - Open in VS Code
  - Add to Workspace
- ✅ Refresh button updates the view
- ✅ Environment overrides are applied correctly

## Troubleshooting

If dependencies don't appear:
1. Make sure you have a `.4DProject` file in the `Project/` subfolder
2. Verify `dependencies.json` exists in `Project/Sources/` and is valid JSON
3. Check the Output panel (View > Output) and select "4D Dependencies Manager"
4. Look for error messages in the VS Code Developer Tools console (`Help > Toggle Developer Tools`)
