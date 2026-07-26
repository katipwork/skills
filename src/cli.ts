// Shebang is added by tsup banner at build time.
import { runTui } from './tui.js';
import { runCli } from './cli-args.js';

// If CLI arguments are provided (beyond just the binary), run in non-interactive mode.
// Otherwise, launch the TUI.
const args = process.argv.slice(2);

if (args.length > 0) {
  runCli(args).catch((err) => {
    console.error('Error:', err.message);
    process.exit(1);
  });
} else {
  runTui().catch((err) => {
    console.error('Unexpected error:', err);
    process.exit(1);
  });
}
