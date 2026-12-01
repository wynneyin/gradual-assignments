import { Fragment, type ReactNode } from 'react';
import type { User } from '../types';

const INLINE_PATTERN =
  /(\*\*[^*\n]+\*\*|\*[^*\n]+\*|`[^`\n]+`|https?:\/\/[^\s<]+|@[a-z0-9_]+)/gi;

interface RichTextProps {
  content: string;
  members: User[];
}

function renderInline(
  text: string,
  members: User[],
  keyPrefix: string,
): ReactNode[] {
  const nodes: ReactNode[] = [];
  let cursor = 0;
  let tokenIndex = 0;

  for (const match of text.matchAll(INLINE_PATTERN)) {
    const start = match.index ?? 0;
    if (start > cursor) {
      nodes.push(
        <Fragment key={`${keyPrefix}-text-${tokenIndex}`}>
          {text.slice(cursor, start)}
        </Fragment>,
      );
      tokenIndex += 1;
    }

    const token = match[0];
    const key = `${keyPrefix}-token-${tokenIndex}`;

    if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(<strong key={key}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(<code key={key}>{token.slice(1, -1)}</code>);
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push(<em key={key}>{token.slice(1, -1)}</em>);
    } else if (/^https?:\/\//i.test(token)) {
      nodes.push(
        <a key={key} href={token} target="_blank" rel="noreferrer">
          {token}
        </a>,
      );
    } else if (token.startsWith('@')) {
      const username = token.slice(1).toLowerCase();
      const member = members.find(
        (candidate) => candidate.username.toLowerCase() === username,
      );
      nodes.push(
        member ? (
          <span key={key} className="mention">
            @{member.name.split(/\s+/)[0]}
          </span>
        ) : (
          <Fragment key={key}>{token}</Fragment>
        ),
      );
    } else {
      nodes.push(<Fragment key={key}>{token}</Fragment>);
    }

    cursor = start + token.length;
    tokenIndex += 1;
  }

  if (cursor < text.length) {
    nodes.push(
      <Fragment key={`${keyPrefix}-tail`}>{text.slice(cursor)}</Fragment>,
    );
  }

  return nodes;
}

function renderBlocks(content: string, members: User[]): ReactNode[] {
  const lines = content.split(/\r?\n/);
  const blocks: ReactNode[] = [];
  let bullets: string[] = [];
  let blockIndex = 0;

  const flushBullets = () => {
    if (bullets.length === 0) return;
    blocks.push(
      <ul key={`list-${blockIndex}`}>
        {bullets.map((item, index) => (
          <li key={`item-${index}`}>
            {renderInline(item, members, `list-${blockIndex}-${index}`)}
          </li>
        ))}
      </ul>,
    );
    blockIndex += 1;
    bullets = [];
  };

  for (const line of lines) {
    const bullet = /^\s*[-*]\s+(.*)$/.exec(line);
    if (bullet) {
      bullets.push(bullet[1]);
      continue;
    }

    flushBullets();

    if (line.trim() === '') {
      blocks.push(<div key={`gap-${blockIndex}`} className="rich-text__gap" />);
      blockIndex += 1;
      continue;
    }

    blocks.push(
      <p key={`p-${blockIndex}`}>
        {renderInline(line, members, `block-${blockIndex}`)}
      </p>,
    );
    blockIndex += 1;
  }

  flushBullets();
  return blocks;
}

/**
 * A deliberately small, XSS-safe rich text renderer for the message
 * composer's markdown-ish toolbar: bold, italic, inline code, links, bullet
 * lists and @mentions. No HTML injection.
 */
export function RichText({ content, members }: RichTextProps) {
  return <div className="rich-text">{renderBlocks(content, members)}</div>;
}
