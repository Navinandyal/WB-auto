# Windows launcher recovery

GitHub DNS now resolves. A command returning immediately without even the opening banner points to a local launcher problem, but the exact state of your Windows file could not be inspected here.

Extract this complete ZIP into your existing project folder, replacing code/scripts. Preserve your filled GREETSYNC_DEPLOYMENT.json, GREETSYNC_RENDER.local.env, .env, backup and Android signing files. The supplied deployment JSON is a blank example, not your live configuration.

In D:\Aikyam\project run:

```bat
cmd.exe /d /c START_GREETSYNC.cmd
```

This fresh alternate entry point bypasses Command Prompt AutoRun commands and opens the same production workflow. RUN_PRODUCTION_SETUP.cmd is also replaced with the same checked launcher. It prints its opening banner, checks files/PowerShell/Node/npm/Git, reports exit codes, pauses on completion and saves a timestamped production-setup-*.log in the project folder. No administrator access or DNS flush is required to start it.

Optional startup-only check, without deploying or changing the database:

```bat
cmd.exe /d /c START_GREETSYNC.cmd -CheckOnly
```

The full workflow still uses saved Render/Supabase configuration, skips a verified completed import, deploys backend code, configures the 20-minute wake scheduler and builds the APK. A launcher cannot repair an ongoing network failure or missing Git repository access. If it fails, share the first error shown. Review logs before sharing; they contain the production command output.

This ZIP contains source, not a newly built APK. Native Windows execution, live deployment and APK building have not been run here.
