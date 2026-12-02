// Startup banner for people at a terminal. Never shown to agents, CI or
// --json runs: they get clean output.

const TITLE = [
  '███████╗██████╗ ██╗      █████╗ ███████╗██╗  ██╗██╗  ██╗██╗████████╗',
  '██╔════╝██╔══██╗██║     ██╔══██╗██╔════╝██║  ██║██║ ██╔╝██║╚══██╔══╝',
  '███████╗██████╔╝██║     ███████║███████╗███████║█████╔╝ ██║   ██║   ',
  '╚════██║██╔═══╝ ██║     ██╔══██║╚════██║██╔══██║██╔═██╗ ██║   ██║   ',
  '███████║██║     ███████╗██║  ██║███████║██║  ██║██║  ██╗██║   ██║   ',
  '╚══════╝╚═╝     ╚══════╝╚═╝  ╚═╝╚══════╝╚═╝  ╚═╝╚═╝  ╚═╝╚═╝   ╚═╝   ',
];

const BYLINE = [
  '░█▀▄░█░█░░░█▀▀░▀█▀░█▀▄░█▀▀░█▀▀░▀█▀░█▀▀░█░█░█░█░▀▀█░▀▀▄',
  '░█▀▄░░█░░░░▀▀█░░█░░█▀▄░█▀▀░█▀▀░░█░░█░█░█░█░░█░░░▀▄░▄▀░',
  '░▀▀░░░▀░░░░▀▀▀░░▀░░▀░▀░▀▀▀░▀▀▀░░▀░░▀▀▀░▀▀▀░░▀░░▀▀░░▀▀▀',
];

// 256-colour purple to pink, one shade per row.
const GRADIENT = [93, 99, 135, 171, 207, 213];

export function shouldShowBanner(json: boolean): boolean {
  return Boolean(process.stdout.isTTY) && !json && !process.env.CI;
}

export function banner(version: string): string {
  const color = !process.env.NO_COLOR;
  const paint = (code: number, s: string) =>
    color ? `\x1b[38;5;${code}m${s}\x1b[0m` : s;
  const dim = (s: string) => (color ? `\x1b[2m${s}\x1b[0m` : s);
  return [
    '',
    ...TITLE.map((line, i) => paint(GRADIENT[i] ?? 213, line)),
    ...BYLINE.map((line) => paint(51, line)),
    dim(`native splash screens from one image · v${version}`),
    '',
  ].join('\n');
}
