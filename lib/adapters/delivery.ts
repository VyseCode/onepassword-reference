export type DeliveryEvent =
  | {
      kind: "vault_invite";
      to: string;
      vaultName: string;
      role: string;
      vaultId: string;
    }
  | {
      kind: "emergency_request";
      to: string;
      ownerEmail: string;
      holdUntil: string;
    };

export interface DeliveryAdapter {
  readonly name: string;
  deliver(event: DeliveryEvent): Promise<void>;
}

class LocalDeliveryAdapter implements DeliveryAdapter {
  readonly name = "local";

  async deliver(event: DeliveryEvent): Promise<void> {
    void event;
  }
}

let adapter: DeliveryAdapter = new LocalDeliveryAdapter();

export function getDeliveryAdapter(): DeliveryAdapter {
  return adapter;
}

export function setDeliveryAdapter(next: DeliveryAdapter): void {
  adapter = next;
}
