import { PrismaClient, ProfilUtilisateur, StatutSalle } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const rooms = [
    { code: "S-101", nom: "Salle TD 101", capacite: 35, statut: StatutSalle.DISPONIBLE },
    { code: "S-102", nom: "Salle TD 102", capacite: 35, statut: StatutSalle.DISPONIBLE },
    { code: "S-103", nom: "Salle TD 103", capacite: 35, statut: StatutSalle.DISPONIBLE },
    { code: "S-104", nom: "Salle TD 104", capacite: 35, statut: StatutSalle.DISPONIBLE },
    { code: "S-105", nom: "Salle TD 105", capacite: 35, statut: StatutSalle.DISPONIBLE },
    { code: "TP-201", nom: "Labo Info 201", capacite: 25, statut: StatutSalle.DISPONIBLE },
    { code: "TP-202", nom: "Labo Info 202", capacite: 25, statut: StatutSalle.DISPONIBLE },
    { code: "TP-203", nom: "Labo Réseaux 203", capacite: 25, statut: StatutSalle.DISPONIBLE },
    { code: "AMPHI-A", nom: "Amphithéâtre A", capacite: 120, statut: StatutSalle.DISPONIBLE },
    { code: "S-109", nom: "Salle Maintenance 109", capacite: 30, statut: StatutSalle.MAINTENANCE },
  ];

  for (const room of rooms) {
    await prisma.salle.upsert({
      where: { code: room.code },
      update: { nom: room.nom, capacite: room.capacite, statut: room.statut },
      create: room,
    });
  }

  const users = [
    { matricule: "ADM-001", nom: "Admin Système", email: "admin@pui-r2.local", profil: ProfilUtilisateur.A1, groupeCode: null },
    { matricule: "SCO-001", nom: "Scolarité Centrale", email: "scolarite@pui-r2.local", profil: ProfilUtilisateur.A2, groupeCode: null },
    { matricule: "ENS-001", nom: "Dr. Karim Mansouri", email: "mansouri@pui-r2.local", profil: ProfilUtilisateur.N1, groupeCode: null },
    { matricule: "ENS-002", nom: "Pr. Nadia Benali", email: "benali@pui-r2.local", profil: ProfilUtilisateur.N1, groupeCode: null },
    { matricule: "DEL-001", nom: "Yacine Délégué G1", email: "del.g1@pui-r2.local", profil: ProfilUtilisateur.N2, groupeCode: "G1" },
    { matricule: "ETD-001", nom: "Amira Haddad", email: "etd001@pui-r2.local", profil: ProfilUtilisateur.N3, groupeCode: "G1" },
    { matricule: "ETD-002", nom: "Rami Boudiaf", email: "etd002@pui-r2.local", profil: ProfilUtilisateur.N3, groupeCode: "G1" },
    { matricule: "ETD-003", nom: "Lina Cherif", email: "etd003@pui-r2.local", profil: ProfilUtilisateur.N3, groupeCode: "G2" },
  ];

  for (const user of users) {
    await prisma.utilisateur.upsert({
      where: { email: user.email },
      update: { nom: user.nom, profil: user.profil, groupeCode: user.groupeCode },
      create: user,
    });
  }

  console.log("PUI R2 seed completed.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });