import { DetailsPage } from "@/components/details-page";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <DetailsPage type="movie" id={(await params).id} />;
}
