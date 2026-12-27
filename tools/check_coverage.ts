const report = await Bun.file(process.argv[2] ?? ".scratch/coverage/lcov.info").text();
const totals = { LF: 0, LH: 0, FNF: 0, FNH: 0 };

for (const record of report.split("end_of_record")) {
  if (!record.trim()) continue;
  for (const key of Object.keys(totals) as Array<keyof typeof totals>) {
    const value = record.match(new RegExp("^" + key + ":([0-9]+)$", "m"));
    if (!value) throw new Error("Invalid LCOV record: missing " + key);
    totals[key] += Number(value[1]);
  }
}

function check(metric: string, hit: number, found: number, minimum: number) {
  if (!found || hit > found) throw new Error("Invalid coverage totals for " + metric);
  const percentage = 100 * hit / found;
  console.log(metric, percentage.toFixed(2) + "%", "(minimum " + minimum + "%)");
  if (percentage < minimum) process.exitCode = 1;
}

check("Lines", totals.LH, totals.LF, 88);
check("Functions", totals.FNH, totals.FNF, 89);
