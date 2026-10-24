
import type { InfrastructureType } from "../models/infrastructure.model.js";
import type { RelationshipType } from "../models/relationship.model.js";
import type { RiskFinding } from "./risk.types.js";

export interface RiskNode {
  id: string;
  type: InfrastructureType;
  value: string;
  riskScore: number;
  tags: string[];
}

export interface RiskLink {
  type: RelationshipType;
  confidence: number;
  relatedNode: RiskNode;
}

export interface RiskContext {
  infrastructure: RiskNode;
  relationships: RiskLink[];
}

export interface RiskRule {
  id: string;
  evaluate: (context: RiskContext) => RiskFinding | null;
}

/**
 * Regra 1:
 * Identifica relações com infraestruturas explicitamente
 * marcadas como ameaças confirmadas.
 *
 * A tag deve ser aplicada somente após validação confiável.
 */
const confirmedThreatRelationshipRule: RiskRule = {
  id: "CONFIRMED_THREAT_RELATIONSHIP",

  evaluate(context) {
    const matches = context.relationships.filter(
      ({ confidence, relatedNode }) =>
        confidence >= 0.8 &&
        relatedNode.tags.includes("confirmed-threat")
    );

    if (matches.length === 0) {
      return null;
    }

    const bestMatch = matches.reduce((best, current) =>
      current.confidence > best.confidence ? current : best
    );

    return {
      code: this.id,
      title: "Relação com ameaça confirmada",
      description:
        "Foi encontrada uma relação com uma infraestrutura " +
        "marcada como ameaça confirmada.",
      points: 35,
      confidence: bestMatch.confidence,
      evidenceIds: matches.map(
        ({ relatedNode }) => relatedNode.id
      )
    };
  }
};

/**
 * Regra 2:
 * Identifica relações com várias infraestruturas
 * previamente confirmadas como ameaças.
 *
 * A pontuação é moderada porque relações compartilhadas
 * também podem ocorrer em infraestruturas legítimas.
 */
const multipleConfirmedThreatsRule: RiskRule = {
  id: "MULTIPLE_CONFIRMED_THREAT_RELATIONSHIPS",

  evaluate(context) {
    const matches = context.relationships.filter(
      ({ confidence, relatedNode }) =>
        confidence >= 0.8 &&
        relatedNode.tags.includes("confirmed-threat")
    );

    const distinctNodes = new Map(
      matches.map(({ relatedNode }) => [
        relatedNode.id,
        relatedNode
      ])
    );

    if (distinctNodes.size < 2) {
      return null;
    }

    return {
      code: this.id,
      title: "Múltiplas relações com ameaças confirmadas",
      description:
        "A infraestrutura está relacionada a pelo menos " +
        "duas infraestruturas previamente confirmadas como ameaças.",
      points: 20,
      confidence:
        matches.reduce(
          (sum, match) => sum + match.confidence,
          0
        ) / matches.length,
      evidenceIds: [...distinctNodes.keys()]
    };
  }
};

/**
 * Catálogo central das regras do SentinelNet.
 */
export const riskRules: RiskRule[] = [
  confirmedThreatRelationshipRule,
  multipleConfirmedThreatsRule
];
