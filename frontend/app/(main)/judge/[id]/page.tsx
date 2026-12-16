import JudgingScreen from "@/components/contest/JudgingScreen";

export default async function JudgePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <JudgingScreen contestId={id} />;
}
