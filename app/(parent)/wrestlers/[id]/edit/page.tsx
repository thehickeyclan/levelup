import { FamilyAthleteForm } from '@/components/family-athlete-form';

export default async function EditWrestler({ params }: { params: Promise<{ id: string }> }) {
  return <FamilyAthleteForm id={(await params).id} />;
}
