import { DetailsPage } from "@/components/details-page";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <DetailsPage type="tv" id={(await params).id} />;
}
