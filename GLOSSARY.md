# CS-Grenade

CS-Grenade is a self-hosted app that helps Counter-Strike 2 teams learn repeatable throws and plan rounds together.

## Language

**Map**: A playable CS2 environment, such as Mirage.
_Avoid_: Level

**Radar**: A top-down image of a **Map**, or of one floor of it. Most Maps have one Radar; Maps with floors above each other, such as Nuke, have one per floor, upper floors first. **Landing Spots** and **Throw Positions** sit on a Radar.
_Avoid_: Level, Layer, Minimap, Overview

**Landing Spot**: Where a grenade is meant to end up on a **Map**.
_Avoid_: Target, Destination

**Throw Position**: Where a player stands and aims to throw on a **Map**.
_Avoid_: Spot, Position (on its own)

**Grenade Lineup**: A repeatable way to throw a particular grenade from a **Throw Position** to a **Landing Spot**.
_Avoid_: Nade, Lineup (on its own), Spot

**Tactic**: A team's plan for a round or part of one.
_Avoid_: Strat, Strategy, Play

## Access

**Installation**: One team's deployment of CS-Grenade, with its own **Members**, **Roles** and data.
_Avoid_: Instance, Workspace, Tenant

**Member**: A person who has joined an **Installation**. Better Auth code keeps its own `user` naming for the sign-in record, which isn't a **Member** until the person joins.
_Avoid_: User, account

**Owner**: The one **Member** who set up the **Installation**, or was handed it later. The Owner can do everything and can't be removed. Holding **Administrator** doesn't make a **Member** the Owner.
_Avoid_: Admin, superuser

**Invite**: A single-use link that lets one person join as a **Member**, optionally with **Roles**. It can expire.

**Role**: A named, colored set of **Permissions** given to the **Members** who have it. Roles are ordered: a **Member** can manage only the Roles and **Members** below their own highest Role.
_Avoid_: Group, rank

**@everyone**: The built-in lowest **Role**, which every **Member** has.

**Permission**: Something a **Role** allows, such as viewing **Members** or creating **Invites**.
_Avoid_: Right, scope

**Administrator**: The **Permission** that grants every other **Permission**.
