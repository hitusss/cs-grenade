# CS-Grenade

CS-Grenade is a self-hosted app that helps Counter-Strike 2 teams learn repeatable throws and plan rounds together.

## Language

**Map**: A playable CS2 environment, such as Mirage.
_Avoid_: Level

**Radar**: A top-down image of a **Map**, or of one floor of it. Most Maps have one Radar; Maps with floors above each other, such as Nuke, have one per floor, upper floors first. **Landing Spots** and **Throw Positions** sit on a Radar.
_Avoid_: Level, Layer, Minimap, Overview

**Landing Spot**: Where a grenade is meant to end up on a **Map**. Every **Grenade Lineup** that lands there shares it, and it goes with the last of them.
_Avoid_: Target, Destination

**Throw Position**: Where a player stands and aims to throw on a **Map**. Each **Grenade Lineup** has its own, on any **Radar** of its **Landing Spot**'s **Map**, such as a floor above it.
_Avoid_: Spot, Position (on its own)

**Grenade Lineup**: A repeatable way to throw a particular grenade from a **Throw Position** to a **Landing Spot**.
_Avoid_: Nade, Lineup (on its own), Spot

**Grenade**: What a **Grenade Lineup** throws: a Smoke, Flash, Molotov or HE. The CT's Incendiary counts as a Molotov.
_Avoid_: Nade, Utility

**Side**: T or CT. A **Grenade Lineup** is for one Side, or for any Side when both can throw it.
_Avoid_: Team, Faction

**Mouse Button**: How a **Grenade Lineup**'s grenade is released. Left throws it far, right lobs it short, and both together land it in between.
_Avoid_: Throw type, Click

**Movement**: How the player moves while throwing: standing, crouching, walking or running. Any other movement, such as running left, is described in the **Member**'s own words.

**Jump Throw**: A throw released mid-jump, which some **Grenade Lineups** need to reach their **Landing Spot**.

**Air Time**: The seconds from a **Grenade Lineup**'s throw until its grenade lands.
_Avoid_: Flight time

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

**Permission**: Something a **Role** allows, such as viewing **Members** or creating **Invites**. A **Member** who can add **Grenade Lineups** can also edit and delete the ones they added; anyone else's need the Permission to edit or delete them. Deleting a **Map** deletes its **Grenade Lineups**, so it needs the Permission to delete those too.
_Avoid_: Right, scope

**Administrator**: The **Permission** that grants every other **Permission**.
