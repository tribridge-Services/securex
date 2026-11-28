// Minimal markdown renderer for the legal files (#, ##, -, paragraphs).
export default function Prose({ md }: { md: string }) {
  const out: React.ReactNode[] = [];
  let list: string[] = [];
  const flush = () => { if (list.length) { out.push(<ul key={`u${out.length}`}>{list.map((l, i) => <li key={i}>{l}</li>)}</ul>); list = []; } };
  md.split('\n').forEach((line, i) => {
    if (line.startsWith('- ')) { list.push(line.slice(2)); return; }
    flush();
    if (line.startsWith('## ')) out.push(<h2 key={i}>{line.slice(3)}</h2>);
    else if (line.startsWith('# ')) out.push(<h1 key={i}>{line.slice(2)}</h1>);
    else if (line.trim()) out.push(<p key={i}>{line}</p>);
  });
  flush();
  return <article className="prose">{out}</article>;
}
