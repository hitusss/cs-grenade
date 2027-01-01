# CS-Grenade

CS-Grenade is a self-hosted app that helps Counter-Strike 2 teams learn repeatable throws and plan rounds together.

## Language

**Map**: A playable CS2 environment, such as Mirage.
_Avoid_: Level

**Radar**: A top-down image of a **Map**, or of one floor of it. Most Maps have one Radar; Maps with floors above each other, such as Nuke, have one per floor. **Landing Spots** and **Throw Positions** sit on a Radar.
_Avoid_: Level, Layer, Minimap, Overview

**Landing Spot**: Where a grenade is meant to end up on a **Map**, shared by every **Grenade Lineup** that lands there.
_Avoid_: Target, Destination

**Throw Position**: Where a player stands and aims to throw on a **Map**. Each **Grenade Lineup** has its own, on any **Radar** of the same **Map** as its **Landing Spot**.
_Avoid_: Spot, Position (on its own)

**Grenade Lineup**: A repeatable way to throw a particular grenade from a **Throw Position** to a **Landing Spot**.
_Avoid_: Nade, Lineup (on its own), Spot

**Grenade**: What a **Grenade Lineup** throws: a Smoke, Flash, Molotov or HE. The CT's Incendiary counts as a Molotov.
_Avoid_: Nade, Utility

**Side**: T or CT. A **Grenade Lineup** or **Tactic** is for one Side, or for any Side when both can use it.
_Avoid_: Team, Faction

**Mouse Button**: How a **Grenade Lineup**'s grenade is released: left, right, or both together.
_Avoid_: Throw type, Click

**Movement**: How the player moves while throwing: standing, crouching, walking, running, or other, such as running left.

**Jump Throw**: A throw released mid-jump, which some **Grenade Lineups** need to reach their **Landing Spot**.

**Air Time**: The seconds from a **Grenade Lineup**'s throw until its grenade lands.
_Avoid_: Flight time

**Tactic**: A team's plan for a round or part of one, with a **Map**, **Side**, description, linked **Grenade Lineups** and **Drawings** on its **Radars**.
_Avoid_: Strat, Strategy, Play

**Drawing**: A pen stroke, arrow or text that a **Tactic** places on a **Radar**.

## Access

**Instance**: One team's deployment of CS-Grenade, with its own **Members**, **Roles** and data.
_Avoid_: Installation, Workspace, Tenant

**Member**: A person who has joined an **Instance**. In code, Better Auth's `user` is the sign-in record and keeps that name; the person becomes a Member only after joining.
_Avoid_: User, account

**Profile**: A **Member**'s page showing who they are and what they've added: their **Grenade Lineups** and **Tactics**. Anyone who can view **Members** sees it, and every **Member** sees their own.
_Avoid_: User profile, account page

**Setup**: The one-time claiming of a new **Instance** by the person who becomes its **Owner**.

**Owner**: The one **Member** who claimed the **Instance** at **Setup**, or received it through an **Ownership Transfer**. The Owner can do everything and can't be removed. Holding **Administrator** doesn't make a **Member** the Owner.
_Avoid_: Admin, superuser

**Ownership Transfer**: The **Owner** handing the **Instance** to another **Member**, who becomes the new **Owner**.

**Invite**: A single-use link that lets one person join as a **Member**, optionally with **Roles**. It can expire.

**Role**: A named set of **Permissions**, optionally colored, given to the **Members** who have it. Roles are ordered: a **Member** can manage only the Roles and **Members** below their own highest Role.
_Avoid_: Group, rank

**@everyone**: The built-in lowest **Role**, which every **Member** has.

**Permission**: Something a **Role** allows, such as viewing **Members** or creating **Invites**.
_Avoid_: Right, scope

**Administrator**: The **Permission** that grants every other **Permission**.

**Access**: What one **Member** may do: everything for the **Owner**, otherwise the **Permissions** and rank of their **Roles**.
