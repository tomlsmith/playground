import { useEffect, useMemo, useState } from "react";

import type { TokenSpan } from "../contracts";
import { tokenLexemes } from "../highlight";
import { useI18n } from "../i18n";
import { SourceIndex } from "../source-index";

const PAGE_SIZE = 200;

interface TokenLedgerProps {
  source: string;
  tokens: readonly TokenSpan[];
}

export function TokenLedger({ source, tokens }: TokenLedgerProps) {
  const { messages } = useI18n();
  const [page, setPage] = useState(1);
  useEffect(() => setPage(1), [source, tokens]);
  const pages = Math.max(1, Math.ceil(tokens.length / PAGE_SIZE));
  const currentPage = Math.min(page, pages);
  const start = (currentPage - 1) * PAGE_SIZE;
  const visible = useMemo(() => tokens.slice(start, start + PAGE_SIZE), [tokens, start]);
  const index = useMemo(() => new SourceIndex(source), [source]);
  const lexemes = useMemo(
    () => tokenLexemes(source, visible, index),
    [source, visible, index],
  );

  if (tokens.length === 0) {
    return <div className="token-ledger">{messages.tokenLedger.empty}</div>;
  }

  return (
    <div className="token-ledger">
      {pages > 1 ? (
        <div className="token-pagination">
          <button type="button" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>
            {messages.tokenLedger.previous}
          </button>
          <label>
            {messages.tokenLedger.pageLabel}
            <input
              type="number"
              min={1}
              max={pages}
              value={currentPage}
              onChange={(event) => {
                const next = event.currentTarget.valueAsNumber;
                if (Number.isFinite(next)) setPage(Math.max(1, Math.min(pages, Math.trunc(next))));
              }}
            />
          </label>
          <button type="button" disabled={currentPage === pages} onClick={() => setPage(currentPage + 1)}>
            {messages.tokenLedger.next}
          </button>
          <span role="status">{messages.tokenLedger.pageSummary(start + 1, start + visible.length, tokens.length)}</span>
        </div>
      ) : null}
      <table>
        <thead>
          <tr>
            <th>{messages.tokenLedger.kind}</th>
            <th>{messages.tokenLedger.bytes}</th>
            <th>{messages.tokenLedger.lexeme}</th>
          </tr>
        </thead>
        <tbody>
          {visible.map((token, index) => (
            <tr key={`${token.range.start}:${token.range.end}:${index}`}>
              <td>{messages.tokenLedger.tokenKinds[token.kind]}</td>
              <td>
                {token.range.start}–{token.range.end}
              </td>
              <td>
                <code>{(lexemes[index] ?? "").replaceAll("\n", "↵")}</code>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
