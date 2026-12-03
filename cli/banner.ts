// Startup banner for people at a terminal. Never shown to agents, CI or
// --json runs: they get clean output.

// Thin line font (figlet "Small"): solid block letters break into stripes in
// terminals with taller line spacing; these don't.
const TITLE = [
  String.raw`  ___ ___ _      _   ___ _  _ _  _____ _____`,
  String.raw` / __| _ \ |    /_\ / __| || | |/ /_ _|_   _|`,
  String.raw` \__ \  _/ |__ / _ \\__ \ __ | ' < | |  | |`,
  String.raw` |___/_| |____/_/ \_\___/_||_|_|\_\___| |_|`,
];

// 256-colour purple to pink, one shade per row.
const GRADIENT = [99, 135, 171, 207];

export function shouldShowBanner(json: boolean): boolean {
  return Boolean(process.stdout.isTTY) && !json && !process.env.CI;
}

export function banner(version: string): string {
  const color = !process.env.NO_COLOR;
  const paint = (code: string, s: string) =>
    color ? `\x1b[${code}m${s}\x1b[0m` : s;
  return [
    '',
    ...TITLE.map((line, i) => paint(`38;5;${GRADIENT[i] ?? 207}`, line)),
    `   ${paint('2', 'by')} ${paint('1;38;5;51', 'StreetGUY32')}  ${paint('2', `· v${version} · native splash screens from one image`)}`,
    '',
  ].join('\n');
}
