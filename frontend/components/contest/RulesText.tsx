/** A contest's rules as the admin typed them: plain text, line breaks kept. */
export default function RulesText({ rules }: { rules: string }) {
  return <p className="whitespace-pre-wrap break-words text-sm leading-6 text-muted-foreground">{rules}</p>;
}
