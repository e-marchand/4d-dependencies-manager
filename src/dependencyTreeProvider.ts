import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import * as os from 'os';

// Output channel for logging
let outputChannel: vscode.OutputChannel;

export function setOutputChannel(channel: vscode.OutputChannel) {
    outputChannel = channel;
}

function log(message: string) {
    if (outputChannel) {
        outputChannel.appendLine(`[${new Date().toLocaleTimeString()}] ${message}`);
    }
}

export class DependencyTreeProvider implements vscode.TreeDataProvider<DependencyItem> {
    private _onDidChangeTreeData: vscode.EventEmitter<DependencyItem | undefined | null | void> = new vscode.EventEmitter<DependencyItem | undefined | null | void>();
    readonly onDidChangeTreeData: vscode.Event<DependencyItem | undefined | null | void> = this._onDidChangeTreeData.event;

    private workspaceRoot: string | undefined;

    constructor(workspaceRoot: string | undefined) {
        this.workspaceRoot = workspaceRoot;
    }

    is4DProject(): boolean {
        if (!this.workspaceRoot) {
            return false;
        }
        const projectFile = this.find4DProjectFile(this.workspaceRoot);
        return projectFile !== undefined;
    }

    refresh(): void {
        this._onDidChangeTreeData.fire();
    }

    getDependenciesJsonPath(): string | undefined {
        if (!this.workspaceRoot) {
            return undefined;
        }

        const projectFile = this.find4DProjectFile(this.workspaceRoot);
        if (!projectFile) {
            return undefined;
        }

        const dependenciesJsonPath = path.join(path.dirname(projectFile), 'Sources', 'dependencies.json');
        return fs.existsSync(dependenciesJsonPath) ? dependenciesJsonPath : undefined;
    }

    async getOrCreateEnvironmentJsonPath(): Promise<{ path: string; created: boolean } | undefined> {
        if (!this.workspaceRoot) {
            return undefined;
        }

        const projectFile = this.find4DProjectFile(this.workspaceRoot);
        if (!projectFile) {
            return undefined;
        }

        const projectDir = path.dirname(path.dirname(projectFile)); // Go up from Project/ProjectName.4DProject to root
        
        // Check if environment4d.json exists in project or parent directories
        const existingPath = this.findEnvironmentJsonPath(projectDir);
        if (existingPath) {
            return { path: existingPath, created: false };
        }

        // Create new environment4d.json in parent directory of project
        const parentDir = path.dirname(projectDir);
        const newPath = path.join(parentDir, 'environment4d.json');
        
        const defaultContent = {
            "dependencies": {}
        };

        try {
            fs.writeFileSync(newPath, JSON.stringify(defaultContent, null, '\t'), 'utf8');
            log(`Created new environment4d.json at: ${newPath}`);
            return { path: newPath, created: true };
        } catch (error) {
            log(`Failed to create environment4d.json: ${error}`);
            return undefined;
        }
    }

    getTreeItem(element: DependencyItem): vscode.TreeItem {
        return element;
    }

    getChildren(element?: DependencyItem): Thenable<DependencyItem[]> {
        if (!this.workspaceRoot) {
            log('No workspace root found');
            vscode.window.showInformationMessage('No 4D project in workspace');
            return Promise.resolve([]);
        }

        log(`Workspace root: ${this.workspaceRoot}`);

        if (element) {
            return Promise.resolve([]);
        } else {
            return Promise.resolve(this.getDependencies());
        }
    }

    private getDependencies(): DependencyItem[] {
        if (!this.workspaceRoot) {
            return [];
        }

        const projectFile = this.find4DProjectFile(this.workspaceRoot);
        if (!projectFile) {
            log('No .4DProject file found');
            return [];
        }

        log(`Found .4DProject file: ${projectFile}`);
        const projectDir = path.dirname(path.dirname(projectFile)); // Go up from Project/ProjectName.4DProject to root
        log(`Project root directory: ${projectDir}`);
        
        // dependencies.json is in Project/Sources/
        const dependenciesJsonPath = path.join(path.dirname(projectFile), 'Sources', 'dependencies.json');
        log(`Looking for dependencies.json at: ${dependenciesJsonPath}`);
        
        if (!fs.existsSync(dependenciesJsonPath)) {
            log('dependencies.json not found');
            return [];
        }

        // Load dependencies.json
        const dependenciesData = JSON.parse(fs.readFileSync(dependenciesJsonPath, 'utf8'));
        const dependenciesJson = dependenciesData.dependencies || dependenciesData; // Handle nested structure
        log(`Loaded dependencies.json with ${Object.keys(dependenciesJson).length} dependencies`);
        
        // Load environment4d.json if exists (check project root and parents)
        const environmentData = this.loadEnvironmentJson(projectDir);
        const environmentJson = environmentData?.dependencies || environmentData;
        if (environmentJson) {
            log(`Loaded environment4d.json with ${Object.keys(environmentJson).length} overrides`);
        }
        
        // Load dependencies-lock.json
        const lockData = this.loadLockJson(projectDir);
        const lockJson = lockData?.dependencies || lockData;
        if (lockJson) {
            log(`Loaded dependencies-lock.json with ${Object.keys(lockJson).length} entries`);
        }

        const dependencies: DependencyItem[] = [];

        for (const [name, config] of Object.entries(dependenciesJson)) {
            const depConfig: any = config;
            const rawEnvConfig: any = environmentJson?.[name] ?? {};
            // Normalize environment override: if it's a string, it's a path
            const envConfig: any = typeof rawEnvConfig === 'string' ? { path: rawEnvConfig } : rawEnvConfig;
            
            // Merge configurations (environment overrides dependencies)
            const mergedConfig = { ...depConfig, ...envConfig };
            
            // Get lock info
            const lockInfo = lockJson?.[name];
            
            // Determine actual path
            let actualPath = this.resolveDependencyPath(name, mergedConfig, lockInfo, projectDir);
            
            log(`Dependency '${name}': path=${actualPath}, loaded=${lockInfo?.loaded}, found=${lockInfo?.found}`);

            const item = new DependencyItem(
                name,
                mergedConfig,
                lockInfo,
                actualPath,
                vscode.TreeItemCollapsibleState.None
            );

            dependencies.push(item);
        }

        log(`Returning ${dependencies.length} dependencies`);
        return dependencies;
    }

    private resolveDependencyPath(name: string, config: any, lockInfo: any, projectDir: string): string | undefined {
        // Priority: 1. explicit path in config, 2. path from lock, 3. default location
        
        if (config.path) {
            let configPath = config.path;
            
            // Handle file:// URIs - strip the protocol
            if (configPath.startsWith('file://')) {
                configPath = configPath.replace(/^file:\/\//, '');
                // Remove trailing slash if present
                configPath = configPath.replace(/\/$/, '');
                log(`Resolved path for '${name}': ${configPath} (from file:// URI)`);
                return configPath;
            }
            
            // Expand tilde to home directory
            if (configPath.startsWith('~')) {
                configPath = configPath.replace('~', os.homedir());
            }
            
            // If it's an absolute path, return as-is
            if (configPath.startsWith('/')) {
                log(`Resolved path for '${name}': ${configPath} (absolute)`);
                return configPath;
            }
            
            // Otherwise, treat as relative to project root
            const resolvedPath = path.join(projectDir, configPath);
            log(`Resolved path for '${name}': ${resolvedPath} (relative to ${projectDir})`);
            return resolvedPath;
        }
        
        if (lockInfo?.path) {
            // Convert HFS path (colon-separated) to POSIX path
            const posixPath = this.hfsPathToPosix(lockInfo.path);
            if (posixPath) {
                log(`Resolved path for '${name}': ${posixPath} (from lock)`);
                return posixPath;
            }
        }
        
        if (config.github) {
            // GitHub dependency without explicit path
            log(`No path for '${name}' (GitHub dependency)`);
            return undefined;
        }
        
        // Default: dependency folder is in parent of environment4d.json
        const envPath = this.findEnvironmentJsonPath(projectDir);
        const envDir = envPath ? path.dirname(envPath) : path.dirname(projectDir);
        const defaultPath = path.join(envDir, name);
        log(`Resolved path for '${name}': ${defaultPath} (default)`);
        return defaultPath;
    }

    private hfsPathToPosix(hfsPath: string): string | undefined {
        // Convert "Macintosh HD:Users:eric:..." to "/Users/eric/..."
        if (!hfsPath.includes(':')) {
            return hfsPath; // Already POSIX
        }
        
        // Remove trailing colon if present
        let cleanPath = hfsPath.endsWith(':') ? hfsPath.slice(0, -1) : hfsPath;
        
        const parts = cleanPath.split(':').filter(p => p.length > 0);
        if (parts.length === 0) {
            return undefined;
        }
        
        // Remove "Macintosh HD" or any volume name if it's the first part
        if (parts[0] === 'Macintosh HD' || parts[0].includes(' HD')) {
            parts.shift();
        }
        
        const posixPath = '/' + parts.join('/');
        log(`Converted HFS path '${hfsPath}' to POSIX '${posixPath}'`);
        return posixPath;
    }

    private find4DProjectFile(dir: string): string | undefined {
        log(`Searching for .4DProject file in: ${dir}`);
        
        // Check in Project subdirectory first (standard location)
        const projectDir = path.join(dir, 'Project');
        if (fs.existsSync(projectDir)) {
            log(`Found Project directory: ${projectDir}`);
            const projectFiles = fs.readdirSync(projectDir);
            const found = projectFiles.find(f => f.endsWith('.4DProject'));
            if (found) {
                const fullPath = path.join(projectDir, found);
                log(`Found .4DProject file: ${fullPath}`);
                return fullPath;
            }
        }

        // Check in current directory as fallback
        if (fs.existsSync(dir)) {
            const files = fs.readdirSync(dir);
            const projectFile = files.find(f => f.endsWith('.4DProject'));
            if (projectFile) {
                const fullPath = path.join(dir, projectFile);
                log(`Found .4DProject file in root: ${fullPath}`);
                return fullPath;
            }
        }

        log('No .4DProject file found');
        return undefined;
    }

    private loadEnvironmentJson(projectDir: string): any {
        const envPath = this.findEnvironmentJsonPath(projectDir);
        if (envPath && fs.existsSync(envPath)) {
            log(`Loading environment4d.json from: ${envPath}`);
            const envData = JSON.parse(fs.readFileSync(envPath, 'utf8'));
            // Handle nested structure: { "dependencies": { ... } }
            return envData.dependencies || envData;
        }
        log('No environment4d.json found');
        return null;
    }

    private findEnvironmentJsonPath(startDir: string): string | undefined {
        let currentDir = startDir;
        
        while (true) {
            const envPath = path.join(currentDir, 'environment4d.json');
            if (fs.existsSync(envPath)) {
                log(`Found environment4d.json at: ${envPath}`);
                return envPath;
            }

            const parentDir = path.dirname(currentDir);
            if (parentDir === currentDir) {
                break; // Reached root
            }
            currentDir = parentDir;
        }

        return undefined;
    }

    private loadLockJson(projectDir: string): any {
        const username = os.userInfo().username;
        const userPrefFolder = `userPreferences.${username}`;
        const lockPath = path.join(projectDir, userPrefFolder, 'dependencies-lock.json');
        
        log(`Looking for dependencies-lock.json at: ${lockPath}`);
        if (fs.existsSync(lockPath)) {
            log(`Loading dependencies-lock.json from: ${lockPath}`);
            const lockData = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
            // Handle nested structure: { "dependencies": { ... } }
            return lockData.dependencies || lockData;
        }
        log('No dependencies-lock.json found');
        return null;
    }
}

export class DependencyItem extends vscode.TreeItem {
    constructor(
        public readonly name: string,
        public readonly config: any,
        public readonly lockInfo: any,
        public readonly actualPath: string | undefined,
        public readonly collapsibleState: vscode.TreeItemCollapsibleState
    ) {
        super(name, collapsibleState);

        this.tooltip = this.buildTooltip();
        this.description = this.buildDescription();
        this.iconPath = this.getIcon();
        this.contextValue = this.config.github ? 'github-dependency' : 'dependency';
    }

    private buildTooltip(): string {
        const lines: string[] = [];
        lines.push(`Name: ${this.name}`);
        
        if (this.config.github) {
            lines.push(`GitHub: ${this.config.github}`);
        }
        
        if (this.actualPath) {
            lines.push(`Path: ${this.actualPath}`);
        }
        
        if (this.lockInfo) {
            const loaded = this.lockInfo.loaded || this.lockInfo.success;
            const found = this.lockInfo.found !== undefined ? this.lockInfo.found : true;
            lines.push(`Status: ${loaded && found ? '✓ Loaded' : '✗ Failed'}`);
            lines.push(`Loaded: ${loaded ? 'Yes' : 'No'}`);
            lines.push(`Found: ${found ? 'Yes' : 'No'}`);
            if (this.lockInfo.path) {
                lines.push(`Lock Path: ${this.lockInfo.path}`);
            }
            if (this.lockInfo.realPath) {
                lines.push(`Real Path: ${this.lockInfo.realPath}`);
            }
        }
        
        return lines.join('\n');
    }

    private buildDescription(): string {
        if (this.config.github) {
            return `� ${this.config.github}`;
        }
        
        const loaded = this.lockInfo?.loaded || this.lockInfo?.success;
        const found = this.lockInfo?.found !== undefined ? this.lockInfo?.found : (this.lockInfo ? true : false);
        
        if (loaded && found) {
            return '✓';
        } else if (this.lockInfo) {
            return '✗';
        }
        
        return '';
    }

    private getIcon(): vscode.ThemeIcon {
        // GitHub dependencies get the GitHub icon
        if (this.config.github) {
            return new vscode.ThemeIcon('github');
        }
        
        const loaded = this.lockInfo?.loaded || this.lockInfo?.success;
        const found = this.lockInfo?.found !== undefined ? this.lockInfo?.found : (this.lockInfo ? true : false);
        
        if (loaded && found) {
            return new vscode.ThemeIcon('package', new vscode.ThemeColor('charts.green'));
        } else if (this.lockInfo) {
            return new vscode.ThemeIcon('warning', new vscode.ThemeColor('charts.red'));
        }
        return new vscode.ThemeIcon('package');
    }
}
