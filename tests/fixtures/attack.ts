// Synthetic ATT&CK-shaped data, never fetched from MITRE during tests.
type FixtureObject = {
  type: string;
  id: string;
  spec_version: string;
  name: string;
  x_mitre_version: string;
  modified: string;
  description?: string;
  x_mitre_domains?: string[];
  x_mitre_shortname?: string;
  external_references?: {
    source_name: string;
    external_id: string;
    url: string;
  }[];
  x_mitre_is_subtechnique?: boolean;
  kill_chain_phases?: { kill_chain_name: string; phase_name: string }[];
  x_mitre_platforms?: string[];
};
export function demonstrationAttack() {
  const base = {
    spec_version: "2.1",
    modified: "2026-11-05T15:11:27.678Z",
    x_mitre_version: "1.0",
    x_mitre_domains: ["enterprise-attack"],
    description: "Synthetic reference; no real-world mapping claim.",
  };
  const technique = (id: string, name: string, uuid: string, sub = false) => ({
    ...base,
    type: "attack-pattern",
    id: "attack-pattern--" + uuid,
    name,
    x_mitre_is_subtechnique: sub,
    external_references: [
      {
        source_name: "mitre-attack",
        external_id: id,
        url: "https://attack.mitre.org/techniques/" + id.replace(".", "/"),
      },
    ],
    kill_chain_phases: [
      { kill_chain_name: "mitre-attack", phase_name: "execution" },
    ],
    x_mitre_platforms: ["Windows"],
  });
  return {
    type: "bundle",
    id: "bundle--11111111-1111-4111-8111-111111111111",
    objects: [
      {
        type: "x-mitre-collection",
        id: "x-mitre-collection--1f5f1533-f617-4ca8-9ab4-6a02367fa019",
        spec_version: "2.1",
        name: "Enterprise ATT&CK",
        x_mitre_version: "20.1",
        modified: base.modified,
      },
      {
        ...base,
        type: "x-mitre-tactic",
        id: "x-mitre-tactic--22222222-2222-4222-8222-222222222222",
        name: "Synthetic execution",
        x_mitre_shortname: "execution",
        external_references: [
          {
            source_name: "mitre-attack",
            external_id: "TA0002",
            url: "https://attack.mitre.org/tactics/TA0002",
          },
        ],
      },
      technique(
        "T1059",
        "Synthetic command interpreter",
        "33333333-3333-4333-8333-333333333333",
      ),
      technique(
        "T1059.001",
        "Synthetic PowerShell reference",
        "44444444-4444-4444-8444-444444444444",
        true,
      ),
    ] as FixtureObject[],
  };
}
