export const adultStatement = 'Ik verklaar dat ik 18 jaar of ouder ben.';
export const adultRequiredEvent = 'sukufeni:adult-confirmation-required';
export type AdultConfirmationRequest = {
  signal?: AbortSignal | null;
  message: string;
  finish: (accepted: boolean) => void;
};
export const adultRequiredCode = 'ADULT_CONFIRMATION_REQUIRED';
export const adultConfirmationMessage = 'Bevestig dat je 18 jaar of ouder bent om verder te gaan.';
export const prohibitedAdultOfferMessage = 'Seksspeeltjes en pornografisch materiaal aanbieden of zoeken is verboden op SukuFeni.';
export const adultContentPolicy = 'Op SukuFeni mag je geen seksspeeltjes of andere producten die bedoeld zijn voor seksuele stimulatie aanbieden of zoeken. Dit geldt voor nieuwe en gebruikte artikelen. Pornografisch materiaal en seksueel expliciete advertentiefoto’s zijn ook verboden.';
export const prohibitedTradeMessage = 'Wapens, munitie en recreatieve drugs, waaronder cannabis, aanbieden of zoeken is verboden op SukuFeni.';
export const prohibitedTradePolicy = 'Vuurwapens, essentiële vuurwapenonderdelen, munitie, zelfverdedigingswapens en realistisch ogende vuurwapenreplica’s zijn verboden, ook voor geverifieerde winkels. Recreatieve drugs, waaronder cannabis en producten die THC bevatten, zijn verboden. Gewone keukenmessen en gereedschap zijn toegestaan.';
