export type Deposit = { reference: string; received: string; amount: number; memo: string };

export function validDay(day: string) {
  const time = Date.parse(day);
  return /^\d{4}-\d\d-\d\d$/.test(day) && Number.isFinite(time)
    && new Date(time).toISOString().slice(0,10) === day && time <= Date.now();
}

function csvRows(file: string) {
  const rows: string[][] = [];
  let row: string[] = [], value = "", quoted = false, closed = false;
  for (let i = 0; i <= file.length; i++) {
    const ch = file[i] ?? "\n";
    if (quoted) {
      if (ch !== '"') value += ch;
      else if (file[i+1] === '"') { value += '"'; i++; }
      else { quoted = false; closed = true; }
    } else if (ch === "," || ch === "\n" || ch === "\r") {
      row.push(value.trim());
      value = "";
      closed = false;
      if (ch !== ",") {
        if (row.some(Boolean)) rows.push(row);
        row = [];
      }
    } else if (closed) throw Error("Unexpected text after a quoted field.");
    else if (ch === '"' && !value) quoted = true;
    else value += ch;
  }
  if (quoted) throw Error("Unclosed CSV quote.");
  const header = rows.shift()?.map(h => h.toLowerCase()) ?? [];
  const column = (names: string[]) => header.findIndex(h => names.includes(h));
  const date = column(["date","posted date","posting date"]), amount = column(["amount","credit"]);
  const ref = column(["reference","transaction id","fitid","reference number"]);
  const memo = column(["description","memo","name"]);
  const status = column(["status"]);
  if (Math.min(date,amount,ref)<0) throw Error("Include Date, Amount and Reference columns.");
  return rows.map(r => {
    if (r.length !== header.length) throw Error("Inconsistent CSV column count.");
    if (status>=0 && !/^(posted|cleared|completed)$/i.test(r[status]!)) throw Error("Export only posted transactions.");
    return [r[date]!,r[amount]!,r[ref]!,r[memo]??""];
  });
}

function ofxRows(file: string) {
  if (/<CURDEF>\s*(?!USD\b)\w/i.test(file)) throw Error("Only USD statements are supported.");
  if ((file.match(/<ACCTID>/gi)??[]).length>1) throw Error("Import one bank account at a time.");
  const rows = file.split(/<STMTTRN>/i).slice(1);
  if (!rows.length) throw Error("No statement transactions found.");
  return rows.map(row => {
    const block = row.split(/<\/(?:STMTTRN|BANKTRANLIST)>/i)[0]!;
    const get = (tag: string) => new RegExp("<"+tag+">\\s*([^<\\r\\n]*)","i").exec(block)?.[1]?.trim() ?? "";
    return [get("DTPOSTED").slice(0,8).replace(/^(\d{4})(\d\d)(\d\d)$/,"$1-$2-$3"),
      get("TRNAMT"),get("FITID"),[get("NAME"),get("MEMO")].filter(Boolean).join(" ")];
  });
}

export function statement(file: string) {
  if (!file.trim() || file.includes("\0")) throw Error("Choose a UTF-8 statement.");
  const rows = /<OFX>/i.test(file) ? ofxRows(file) : csvRows(file.replace(/^\uFEFF/,""));
  const deposits: Deposit[] = [];
  if (!rows.length || rows.length>1000) throw Error("Import between 1 and 1,000 rows.");
  for (const [day="",raw="",reference="",memo=""] of rows) {
    const received = day.replace(/^(\d\d?)\/(\d\d?)\/(\d{4})$/,(_,m,d,y)=>y+"-"+m.padStart(2,"0")+"-"+d.padStart(2,"0"));
    if (!/^[+-]?\$?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(raw)) throw Error("Check USD amounts and decimal places.");
    const amount = Math.round(Number(raw.replace(/[$,]/g,""))*100);
    if (amount<=0) continue;
    if (!validDay(received) || amount>2147483647 || !reference || reference.length>150 || memo.length>1000)
      throw Error("Check dates, credit amounts and unique transaction references.");
    deposits.push({received,amount,reference,memo});
  }
  return {deposits,skipped:rows.length-deposits.length};
}
