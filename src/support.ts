export const supportCategories = { question: 'Vraag', request: 'Verzoek', complaint: 'Klacht' } as const;
export const supportStatuses = { open: 'Open', answered: 'Beantwoord', closed: 'Gesloten' } as const;
export type SupportCategory = keyof typeof supportCategories;
export type SupportStatus = keyof typeof supportStatuses;
export type SupportTicket = {
  id: string; subject: string; category: SupportCategory; status: SupportStatus;
  updated_at: string; requester?: string;
};
export type SupportMessage = { id: string; staff: boolean; mine: boolean; body: string; created_at: string };
export const supportReference = (id: string) => id.slice(0, 8).toUpperCase();
