---
name: align-domain-boundaries-across-workspaces
subject: Organization of product domains across applications, contracts,
  database schemas, and synchronization packages.
requirement: Use consistent domain names and ownership boundaries wherever the
  same product concept is implemented across workspaces. Group shared schemas,
  database tables, queries, mutations, and application behavior by the domain
  they represent. Each workspace should contain only the domains and
  responsibilities relevant to its purpose.
purpose: Make related implementations discoverable across the monorepo and
  prevent individual workspaces from developing conflicting domain boundaries.
---

Access is one domain. Permissions, Roles (identity, validation, ordering) and Role assignment share contracts in contracts/access. All access tables (Installation ownership, Roles, Permissions, Role assignment, Invites) stay together in the database's access schema file. Workflow code such as mutators, queries and UI may still be grouped by the feature that uses it (roles, members, invites, ownership).

Concepts shared by several features, such as Side and Grenade, get their own domain.

Preserve package responsibilities and existing dependency directions. Do not introduce a feature directory in every workspace merely for structural symmetry.
