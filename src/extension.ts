// The module 'vscode' contains the VS Code extensibility API
// Import the module and reference it with the alias vscode in your code below
import * as vscode from 'vscode';
import { exec } from 'child_process';
import { DependencyTreeProvider, DependencyItem, setOutputChannel } from './dependencyTreeProvider';

// This method is called when your extension is activated
// Your extension is activated the very first time the command is executed
export function activate(context: vscode.ExtensionContext) {

	console.log('4D Dependencies Manager extension is now active!');

	// Create output channel for logging
	const outputChannel = vscode.window.createOutputChannel('4D Dependencies Manager');
	setOutputChannel(outputChannel);
	outputChannel.appendLine('4D Dependencies Manager activated');

	const workspaceRoot = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
	outputChannel.appendLine(`Workspace root: ${workspaceRoot}`);

	// Create tree data provider
	const dependencyProvider = new DependencyTreeProvider(workspaceRoot);

	// Check if this is a 4D project (Project/*.4DProject) and set context
	const updateProjectDetectedContext = () => {
		const detected = has4DProjectInAnyWorkspace();
		outputChannel.appendLine(`4D project detected: ${detected}`);
		vscode.commands.executeCommand('setContext', '4d:projectDetected', detected);
	};

	updateProjectDetectedContext();
	
	// Register tree view
	const treeView = vscode.window.createTreeView('4dDependencies', {
		treeDataProvider: dependencyProvider
	});

	// Register refresh command
	const refreshCommand = vscode.commands.registerCommand('4d-dependencies-manager.refresh', () => {
		dependencyProvider.refresh();
	});

	// Register show in Finder command
	const showInFinderCommand = vscode.commands.registerCommand('4d-dependencies-manager.showInFinder', (item: DependencyItem) => {
		if (item.actualPath) {
			exec(`open -R "${item.actualPath}"`);
		} else {
			vscode.window.showWarningMessage(`Path not found for dependency: ${item.name}`);
		}
	});

	// Register open in VS Code command
	const openInVSCodeCommand = vscode.commands.registerCommand('4d-dependencies-manager.openInVSCode', async (item: DependencyItem) => {
		if (item.actualPath) {
			await vscode.commands.executeCommand('vscode.openFolder', vscode.Uri.file(item.actualPath), true);
		} else {
			vscode.window.showWarningMessage(`Path not found for dependency: ${item.name}`);
		}
	});

	// Register add to workspace command
	const addToWorkspaceCommand = vscode.commands.registerCommand('4d-dependencies-manager.addToWorkspace', (item: DependencyItem) => {
		if (item.actualPath) {
			const workspaceFolders = vscode.workspace.workspaceFolders || [];
			const alreadyInWorkspace = workspaceFolders.some(folder => folder.uri.fsPath === item.actualPath);
			
			if (alreadyInWorkspace) {
				vscode.window.showInformationMessage(`${item.name} is already in the workspace`);
			} else {
				vscode.workspace.updateWorkspaceFolders(
					workspaceFolders.length,
					0,
					{ uri: vscode.Uri.file(item.actualPath), name: item.name }
				);
			}
		} else {
			vscode.window.showWarningMessage(`Path not found for dependency: ${item.name}`);
		}
	});

	// Register open on GitHub command
	const openOnGitHubCommand = vscode.commands.registerCommand('4d-dependencies-manager.openOnGitHub', (item: DependencyItem) => {
		if (item.config.github) {
			const url = `https://github.com/${item.config.github}`;
			vscode.env.openExternal(vscode.Uri.parse(url));
		} else {
			vscode.window.showWarningMessage(`${item.name} is not a GitHub dependency`);
		}
	});

	// Register open dependencies.json command
	const openDependenciesJsonCommand = vscode.commands.registerCommand('4d-dependencies-manager.openDependenciesJson', async () => {
		const depJsonPath = dependencyProvider.getDependenciesJsonPath();
		if (depJsonPath) {
			const doc = await vscode.workspace.openTextDocument(depJsonPath);
			await vscode.window.showTextDocument(doc);
		} else {
			vscode.window.showWarningMessage('dependencies.json not found in Project/Sources/');
		}
	});

	// Register open/create environment4d.json command
	const openEnvironmentJsonCommand = vscode.commands.registerCommand('4d-dependencies-manager.openEnvironmentJson', async () => {
		const result = await dependencyProvider.getOrCreateEnvironmentJsonPath();
		if (result) {
			const doc = await vscode.workspace.openTextDocument(result.path);
			await vscode.window.showTextDocument(doc);
			if (result.created) {
				vscode.window.showInformationMessage(`Created new environment4d.json at ${result.path}`);
			}
		} else {
			vscode.window.showErrorMessage('Unable to create environment4d.json');
		}
	});

	// Watch for workspace folder changes
	const workspaceFoldersChangeListener = vscode.workspace.onDidChangeWorkspaceFolders(() => {
		outputChannel.appendLine('Workspace folders changed. Re-evaluating 4D project detection.');
		updateProjectDetectedContext();
		dependencyProvider.refresh();
	});

	// Watch for creation/deletion/rename of .4DProject files under any Project folder
	const watcher = vscode.workspace.createFileSystemWatcher('**/Project/*.4DProject');
	const onFsChange = (uri: vscode.Uri) => {
		outputChannel.appendLine(`Detected change in: ${uri.fsPath}`);
		updateProjectDetectedContext();
		dependencyProvider.refresh();
	};
	watcher.onDidCreate(onFsChange, null, context.subscriptions);
	watcher.onDidDelete(onFsChange, null, context.subscriptions);
	watcher.onDidChange(onFsChange, null, context.subscriptions);

	context.subscriptions.push(treeView);
	context.subscriptions.push(outputChannel);
	context.subscriptions.push(refreshCommand);
	context.subscriptions.push(showInFinderCommand);
	context.subscriptions.push(openInVSCodeCommand);
	context.subscriptions.push(addToWorkspaceCommand);
	context.subscriptions.push(openOnGitHubCommand);
	context.subscriptions.push(openDependenciesJsonCommand);
	context.subscriptions.push(openEnvironmentJsonCommand);
	context.subscriptions.push(workspaceFoldersChangeListener);
	context.subscriptions.push(watcher);
}

// This method is called when your extension is deactivated
export function deactivate() {}

function has4DProjectInAnyWorkspace(): boolean {
	const folders = vscode.workspace.workspaceFolders || [];
	for (const folder of folders) {
		const projectGlob = new vscode.RelativePattern(folder, 'Project/*.4DProject');
		const matches = vscode.workspace.findFiles(projectGlob, undefined, 1);
		// Note: findFiles returns a Thenable; however, activation flow needs sync value for first pass.
		// We'll use a best-effort synchronous hint by checking if the expected path exists via fs, falling back to async update.
	}
	// Async evaluation to set the context once results return
	vscode.workspace.findFiles('**/Project/*.4DProject', undefined, 1).then(uris => {
		vscode.commands.executeCommand('setContext', '4d:projectDetected', uris.length > 0);
	});
	// Return false for initial sync path; the async call above will correct it shortly.
	return false;
}
