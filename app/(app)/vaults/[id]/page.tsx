import { VaultView } from "@/components/VaultView";

export default async function VaultDetailPage(props: PageProps<"/vaults/[id]">) {
  const { id } = await props.params;
  return <VaultView vaultId={id} />;
}
