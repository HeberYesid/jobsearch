import type { NetworkingContact, NetworkingOverview, outreachKinds } from "../domain/networking";

export function outreachDraft(
  contact: Pick<NetworkingContact, "name" | "company">,
  vacancy: NetworkingOverview["scope"],
  language: "es" | "en",
  kind: typeof outreachKinds[number],
  approvedWording?: string,
) {
  const es = language === "es";
  const subject = vacancy
    ? es ? `la vacante de ${vacancy.title} en ${contact.company}` : `the ${vacancy.title} opening at ${contact.company}`
    : es ? `las oportunidades en ${contact.company}` : `opportunities at ${contact.company}`;
  const message = es ? {
    introduction: `Me interesa conocer más sobre ${subject}. ¿Podrías orientarme sobre el equipo o el canal adecuado para consultar?`,
    follow_up: `Quisiera retomar el tema de ${subject}. ¿Hay algún próximo paso que me sugieras?`,
    referral: `Me interesa saber más sobre ${subject}. ¿Te parecería bien que conversemos sobre el proceso de referidos y si aplica a mi caso?`,
  } : {
    introduction: `I'd like to learn more about ${subject}. Could you point me toward the team or the best place to ask?`,
    follow_up: `I'd like to follow up about ${subject}. Is there a next step you would suggest?`,
    referral: `I'd like to learn more about ${subject}. Would you be open to talking about the referral process and whether it might apply to me?`,
  };
  return [es ? `Hola, ${contact.name}:` : `Hi ${contact.name},`, message[kind],
    approvedWording, es ? "Gracias por tu tiempo." : "Thanks for your time."].filter(Boolean).join("\n\n");
}
