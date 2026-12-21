import type { AuditEventDto } from '@cauri/contracts';
import { auditActionLabelsFr, formatFcfa, paymentMethodLabelsFr } from '@cauri/contracts';
import { PAYMENT_METHODS, type PaymentMethod } from '@cauri/domain';
import { firstName } from './format';

/** A sentence, as text runs; `strong` runs are people's names. */
export type Sentence = readonly { text: string; strong?: boolean }[];

export type JournalTone = 'wait' | 'ok' | 'late' | 'brand';

export interface JournalLine {
  seq: number;
  sentence: Sentence;
  tone: JournalTone;
  occurredAt: string;
}

type Data = Readonly<Record<string, unknown>>;

const asData = (value: unknown): Data =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Data) : {};

const numberOf = (data: Data, key: string): number | null =>
  typeof data[key] === 'number' ? data[key] : null;

const stringOf = (data: Data, key: string): string | null =>
  typeof data[key] === 'string' ? data[key] : null;

function methodOf(data: Data): string | null {
  const method = data.method;
  return PAYMENT_METHODS.includes(method as PaymentMethod)
    ? paymentMethodLabelsFr[method as PaymentMethod]
    : null;
}

/** "par MTN MoMo", "en espèces". */
function byMethod(data: Data): string {
  const method = methodOf(data);
  if (method === null) return '';
  return data.method === 'CASH' ? ' en espèces' : ` par ${method}`;
}

/**
 * Turns an audit event into a French sentence. `names` maps membership ids to
 * display names; unknown members (who left) fall back to a neutral word.
 */
export function describeEvent(
  event: AuditEventDto,
  names: ReadonlyMap<string, string>,
): JournalLine {
  const data = asData(event.data);
  const actor = event.actor ? firstName(event.actor.displayName) : 'Cauri';
  const member = (key: string) => {
    const id = stringOf(data, key);
    const name = id === null ? undefined : names.get(id);
    return name === undefined ? 'un membre' : firstName(name);
  };
  const amount = numberOf(data, 'amount');
  const money = amount === null ? '' : ` ${formatFcfa(amount)}`;
  const who = { text: actor, strong: true };

  const line = (sentence: Sentence, tone: JournalTone): JournalLine => ({
    seq: event.seq,
    sentence,
    tone,
    occurredAt: event.occurredAt,
  });

  switch (event.action) {
    case 'CONTRIBUTION_DECLARED':
      return line([who, { text: ` a déclaré${money}${byMethod(data)}` }], 'wait');
    case 'DECLARATION_CONFIRMED':
      return line(
        [
          who,
          { text: ' a confirmé le paiement de ' },
          { text: member('membershipId'), strong: true },
        ],
        'ok',
      );
    case 'DECLARATION_REJECTED': {
      const reason = stringOf(data, 'reason');
      return line(
        [
          who,
          { text: ' a rejeté la déclaration de ' },
          { text: member('membershipId'), strong: true },
          ...(reason ? [{ text: ` : ${reason}` }] : []),
        ],
        'late',
      );
    }
    case 'PAYMENT_RECORDED':
      return line(
        [
          who,
          { text: ` a enregistré${money}${byMethod(data)} pour ` },
          { text: member('membershipId'), strong: true },
        ],
        'ok',
      );
    case 'PAYOUT_RECORDED': {
      const round = numberOf(data, 'roundNumber');
      return line(
        [
          who,
          { text: ` a versé${money} à ` },
          { text: member('beneficiaryMembershipId'), strong: true },
          ...(round === null ? [] : [{ text: ` (tour ${round})` }]),
        ],
        'brand',
      );
    }
    case 'MEMBER_JOINED':
      return line([who, { text: ' a rejoint la tontine' }], 'brand');
    case 'MEMBER_LEFT':
      return line([who, { text: ' a quitté la tontine' }], 'brand');
    case 'DRAW_REVEALED':
      return line([{ text: 'Tirage au sort effectué et vérifiable' }], 'brand');
    default:
      return line([{ text: auditActionLabelsFr[event.action] }, { text: ' par ' }, who], 'brand');
  }
}
