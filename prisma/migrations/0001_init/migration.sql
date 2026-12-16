-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('ADMIN', 'MANAGEMENT', 'LOGISTICS', 'OPERATOR', 'AIRPORT_HEAD', 'ACCOUNTANT', 'COMMERCE');

-- CreateEnum
CREATE TYPE "SiteKind" AS ENUM ('AIRPORT', 'DEPOT', 'RENTED');

-- CreateEnum
CREATE TYPE "OwnerKind" AS ENUM ('COMPANY', 'AIRLINE', 'GOVERNMENT_RESERVE', 'DEFENSE', 'OTHER');

-- CreateEnum
CREATE TYPE "SupplierKind" AS ENUM ('LOCAL', 'IMPORT_USD', 'IMPORT_UZS');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('UNPAID', 'PARTIAL', 'PAID');

-- CreateEnum
CREATE TYPE "DocKind" AS ENUM ('INVOICE', 'ST1', 'QUALITY_PASSPORT', 'WAYBILL', 'CUSTOMS_DECL', 'RAIL_INVOICE', 'OTHER');

-- CreateEnum
CREATE TYPE "WagonStatus" AS ENUM ('PLANNED', 'IN_TRANSIT', 'ARRIVED', 'UNLOADING', 'ACCEPTED', 'PARTIAL', 'REJECTED', 'REDIRECTED');

-- CreateEnum
CREATE TYPE "OpType" AS ENUM ('DRAIN', 'TRANSFER_IN', 'LOAN_RETURN_IN', 'INVENTORY_SURPLUS', 'REFUEL', 'TRANSFER_OUT', 'LOAN_OUT', 'NATURAL_LOSS', 'INVENTORY_SHORTAGE');

-- CreateEnum
CREATE TYPE "OpStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'APPROVED', 'RETURNED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "CorrectionKind" AS ENUM ('CANCEL', 'REPLACE');

-- CreateEnum
CREATE TYPE "CorrectionStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "DayStatus" AS ENUM ('PENDING', 'APPROVED', 'RETURNED');

-- CreateTable
CREATE TABLE "User" (
    "id" SERIAL NOT NULL,
    "login" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "airportId" INTEGER,
    "telegramChat" TEXT,
    "telegramLinkCode" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "totpSecret" TEXT,
    "totpEnabled" BOOLEAN NOT NULL DEFAULT false,
    "lang" TEXT NOT NULL DEFAULT 'uz',
    "sessionVersion" INTEGER NOT NULL DEFAULT 0,
    "mustChangePassword" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Airport" (
    "id" SERIAL NOT NULL,
    "code" TEXT NOT NULL,
    "nameUz" TEXT NOT NULL,
    "nameRu" TEXT NOT NULL,
    "kind" "SiteKind" NOT NULL DEFAULT 'AIRPORT',
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "Airport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FuelGrade" (
    "id" SERIAL NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "FuelGrade_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Owner" (
    "id" SERIAL NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "OwnerKind" NOT NULL,
    "excludeFromSupply" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Owner_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Airline" (
    "id" SERIAL NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "Airline_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Supplier" (
    "id" SERIAL NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "SupplierKind" NOT NULL,
    "station" TEXT,

    CONSTRAINT "Supplier_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Tank" (
    "id" SERIAL NOT NULL,
    "airportId" INTEGER NOT NULL,
    "code" TEXT NOT NULL,
    "gradeId" INTEGER,
    "capacityM3" INTEGER NOT NULL,
    "capacityKg" INTEGER NOT NULL,
    "techKg" INTEGER NOT NULL,
    "inService" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "Tank_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Rate" (
    "id" SERIAL NOT NULL,
    "key" TEXT NOT NULL,
    "value" DECIMAL(18,6) NOT NULL,
    "validFrom" DATE NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Rate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExchangeRate" (
    "id" SERIAL NOT NULL,
    "date" DATE NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "rate" DECIMAL(14,4) NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'CBU',

    CONSTRAINT "ExchangeRate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RailTariff" (
    "id" SERIAL NOT NULL,
    "fromStation" TEXT NOT NULL,
    "airportId" INTEGER NOT NULL,
    "usdPerTon" DECIMAL(10,2) NOT NULL,
    "transitDays" INTEGER NOT NULL,
    "validFrom" DATE NOT NULL,

    CONSTRAINT "RailTariff_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Contract" (
    "id" SERIAL NOT NULL,
    "number" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "supplierId" INTEGER NOT NULL,
    "gradeId" INTEGER NOT NULL,
    "ownerId" INTEGER NOT NULL,
    "volumeKg" INTEGER NOT NULL,
    "price" DECIMAL(18,4) NOT NULL,
    "currency" TEXT NOT NULL,
    "priceWithVat" BOOLEAN NOT NULL DEFAULT false,
    "paymentStatus" "PaymentStatus" NOT NULL DEFAULT 'UNPAID',
    "closed" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Contract_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Batch" (
    "id" SERIAL NOT NULL,
    "code" TEXT NOT NULL,
    "contractId" INTEGER NOT NULL,
    "airportId" INTEGER NOT NULL,

    CONSTRAINT "Batch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Document" (
    "id" SERIAL NOT NULL,
    "batchId" INTEGER NOT NULL,
    "wagonId" INTEGER,
    "kind" "DocKind" NOT NULL,
    "number" TEXT,
    "fileName" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "uploadedById" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Document_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Wagon" (
    "id" SERIAL NOT NULL,
    "number" TEXT NOT NULL,
    "enakl" TEXT,
    "batchId" INTEGER NOT NULL,
    "airportId" INTEGER NOT NULL,
    "fromStation" TEXT NOT NULL,
    "enaklWeightKg" INTEGER NOT NULL,
    "factWeightKg" INTEGER,
    "shippedAt" DATE NOT NULL,
    "expectedAt" DATE NOT NULL,
    "arrivedAt" DATE,
    "status" "WagonStatus" NOT NULL DEFAULT 'IN_TRANSIT',
    "hasSt1" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Wagon_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CostSheet" (
    "id" SERIAL NOT NULL,
    "batchId" INTEGER NOT NULL,
    "forecast" JSONB NOT NULL,
    "fact" JSONB,
    "locked" BOOLEAN NOT NULL DEFAULT false,
    "lockedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CostSheet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SalePrice" (
    "id" SERIAL NOT NULL,
    "gradeId" INTEGER NOT NULL,
    "airportId" INTEGER,
    "airlineId" INTEGER,
    "usdPerTon" DECIMAL(12,2) NOT NULL,
    "validFrom" DATE NOT NULL,

    CONSTRAINT "SalePrice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Operation" (
    "id" SERIAL NOT NULL,
    "airportId" INTEGER NOT NULL,
    "day" DATE NOT NULL,
    "at" TIMESTAMP(3) NOT NULL,
    "type" "OpType" NOT NULL,
    "gradeId" INTEGER NOT NULL,
    "ownerId" INTEGER NOT NULL,
    "tankId" INTEGER,
    "airlineId" INTEGER,
    "counterAirportId" INTEGER,
    "counterOwnerId" INTEGER,
    "wagonId" INTEGER,
    "docNo" TEXT,
    "aircraft" TEXT,
    "volumeL" INTEGER,
    "densityKgM3" DECIMAL(6,1),
    "temperatureC" DECIMAL(4,1),
    "massKg" INTEGER NOT NULL,
    "status" "OpStatus" NOT NULL DEFAULT 'DRAFT',
    "note" TEXT,
    "createdById" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "correctsId" INTEGER,

    CONSTRAINT "Operation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OpeningBalance" (
    "id" SERIAL NOT NULL,
    "airportId" INTEGER NOT NULL,
    "gradeId" INTEGER NOT NULL,
    "ownerId" INTEGER NOT NULL,
    "asOf" DATE NOT NULL,
    "massKg" INTEGER NOT NULL,

    CONSTRAINT "OpeningBalance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConsumptionHistory" (
    "id" SERIAL NOT NULL,
    "airportId" INTEGER NOT NULL,
    "gradeId" INTEGER NOT NULL,
    "airlineId" INTEGER,
    "day" DATE NOT NULL,
    "massKg" INTEGER NOT NULL,

    CONSTRAINT "ConsumptionHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TankMeasurement" (
    "id" SERIAL NOT NULL,
    "tankId" INTEGER NOT NULL,
    "airportId" INTEGER NOT NULL,
    "at" TIMESTAMP(3) NOT NULL,
    "levelMm" INTEGER,
    "volumeL" INTEGER NOT NULL,
    "densityKgM3" DECIMAL(6,1) NOT NULL,
    "temperatureC" DECIMAL(4,1) NOT NULL,
    "massKg" INTEGER NOT NULL,
    "createdById" INTEGER,
    "note" TEXT,

    CONSTRAINT "TankMeasurement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TankCalibration" (
    "id" SERIAL NOT NULL,
    "tankId" INTEGER NOT NULL,
    "levelMm" INTEGER NOT NULL,
    "volumeL" INTEGER NOT NULL,

    CONSTRAINT "TankCalibration_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CorrectionRequest" (
    "id" SERIAL NOT NULL,
    "operationId" INTEGER NOT NULL,
    "airportId" INTEGER NOT NULL,
    "kind" "CorrectionKind" NOT NULL,
    "proposed" JSONB,
    "reason" TEXT NOT NULL,
    "status" "CorrectionStatus" NOT NULL DEFAULT 'PENDING',
    "requestedById" INTEGER NOT NULL,
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decidedById" INTEGER,
    "decidedAt" TIMESTAMP(3),
    "decisionComment" TEXT,
    "newOperationId" INTEGER,

    CONSTRAINT "CorrectionRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DayApproval" (
    "id" SERIAL NOT NULL,
    "airportId" INTEGER NOT NULL,
    "day" DATE NOT NULL,
    "status" "DayStatus" NOT NULL DEFAULT 'PENDING',
    "comment" TEXT,
    "userId" INTEGER,
    "decidedAt" TIMESTAMP(3),

    CONSTRAINT "DayApproval_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BalanceSnapshot" (
    "id" SERIAL NOT NULL,
    "airportId" INTEGER NOT NULL,
    "gradeId" INTEGER NOT NULL,
    "ownerId" INTEGER NOT NULL,
    "month" TEXT NOT NULL,
    "massKg" INTEGER NOT NULL,

    CONSTRAINT "BalanceSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MonthClose" (
    "id" SERIAL NOT NULL,
    "airportId" INTEGER NOT NULL,
    "month" TEXT NOT NULL,
    "closedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedById" INTEGER NOT NULL,
    "reopenReason" TEXT,

    CONSTRAINT "MonthClose_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER,
    "entity" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "before" JSONB,
    "after" JSONB,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Alert" (
    "id" SERIAL NOT NULL,
    "level" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "airportId" INTEGER,
    "key" TEXT NOT NULL,
    "sentAt" TIMESTAMP(3),
    "recipients" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Alert_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_login_key" ON "User"("login");

-- CreateIndex
CREATE UNIQUE INDEX "Airport_code_key" ON "Airport"("code");

-- CreateIndex
CREATE UNIQUE INDEX "FuelGrade_code_key" ON "FuelGrade"("code");

-- CreateIndex
CREATE UNIQUE INDEX "Owner_code_key" ON "Owner"("code");

-- CreateIndex
CREATE UNIQUE INDEX "Airline_code_key" ON "Airline"("code");

-- CreateIndex
CREATE UNIQUE INDEX "Supplier_code_key" ON "Supplier"("code");

-- CreateIndex
CREATE UNIQUE INDEX "Tank_airportId_code_key" ON "Tank"("airportId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "Rate_key_validFrom_key" ON "Rate"("key", "validFrom");

-- CreateIndex
CREATE UNIQUE INDEX "ExchangeRate_date_currency_key" ON "ExchangeRate"("date", "currency");

-- CreateIndex
CREATE UNIQUE INDEX "RailTariff_fromStation_airportId_validFrom_key" ON "RailTariff"("fromStation", "airportId", "validFrom");

-- CreateIndex
CREATE UNIQUE INDEX "Contract_number_key" ON "Contract"("number");

-- CreateIndex
CREATE UNIQUE INDEX "Batch_code_key" ON "Batch"("code");

-- CreateIndex
CREATE INDEX "Document_batchId_idx" ON "Document"("batchId");

-- CreateIndex
CREATE UNIQUE INDEX "Wagon_number_shippedAt_key" ON "Wagon"("number", "shippedAt");

-- CreateIndex
CREATE UNIQUE INDEX "CostSheet_batchId_key" ON "CostSheet"("batchId");

-- CreateIndex
CREATE INDEX "Operation_airportId_day_idx" ON "Operation"("airportId", "day");

-- CreateIndex
CREATE INDEX "Operation_airportId_gradeId_ownerId_day_idx" ON "Operation"("airportId", "gradeId", "ownerId", "day");

-- CreateIndex
CREATE INDEX "Operation_type_day_idx" ON "Operation"("type", "day");

-- CreateIndex
CREATE UNIQUE INDEX "OpeningBalance_airportId_gradeId_ownerId_key" ON "OpeningBalance"("airportId", "gradeId", "ownerId");

-- CreateIndex
CREATE UNIQUE INDEX "ConsumptionHistory_airportId_gradeId_airlineId_day_key" ON "ConsumptionHistory"("airportId", "gradeId", "airlineId", "day");

-- CreateIndex
CREATE INDEX "TankMeasurement_airportId_at_idx" ON "TankMeasurement"("airportId", "at");

-- CreateIndex
CREATE UNIQUE INDEX "TankCalibration_tankId_levelMm_key" ON "TankCalibration"("tankId", "levelMm");

-- CreateIndex
CREATE INDEX "CorrectionRequest_airportId_status_idx" ON "CorrectionRequest"("airportId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "DayApproval_airportId_day_key" ON "DayApproval"("airportId", "day");

-- CreateIndex
CREATE INDEX "BalanceSnapshot_airportId_month_idx" ON "BalanceSnapshot"("airportId", "month");

-- CreateIndex
CREATE UNIQUE INDEX "BalanceSnapshot_airportId_gradeId_ownerId_month_key" ON "BalanceSnapshot"("airportId", "gradeId", "ownerId", "month");

-- CreateIndex
CREATE UNIQUE INDEX "MonthClose_airportId_month_key" ON "MonthClose"("airportId", "month");

-- CreateIndex
CREATE INDEX "AuditLog_entity_entityId_idx" ON "AuditLog"("entity", "entityId");

-- CreateIndex
CREATE UNIQUE INDEX "Alert_key_key" ON "Alert"("key");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_airportId_fkey" FOREIGN KEY ("airportId") REFERENCES "Airport"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Tank" ADD CONSTRAINT "Tank_airportId_fkey" FOREIGN KEY ("airportId") REFERENCES "Airport"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Tank" ADD CONSTRAINT "Tank_gradeId_fkey" FOREIGN KEY ("gradeId") REFERENCES "FuelGrade"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RailTariff" ADD CONSTRAINT "RailTariff_airportId_fkey" FOREIGN KEY ("airportId") REFERENCES "Airport"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contract" ADD CONSTRAINT "Contract_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contract" ADD CONSTRAINT "Contract_gradeId_fkey" FOREIGN KEY ("gradeId") REFERENCES "FuelGrade"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contract" ADD CONSTRAINT "Contract_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "Owner"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Batch" ADD CONSTRAINT "Batch_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "Contract"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Batch" ADD CONSTRAINT "Batch_airportId_fkey" FOREIGN KEY ("airportId") REFERENCES "Airport"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Document" ADD CONSTRAINT "Document_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "Batch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Document" ADD CONSTRAINT "Document_wagonId_fkey" FOREIGN KEY ("wagonId") REFERENCES "Wagon"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Document" ADD CONSTRAINT "Document_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Wagon" ADD CONSTRAINT "Wagon_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "Batch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Wagon" ADD CONSTRAINT "Wagon_airportId_fkey" FOREIGN KEY ("airportId") REFERENCES "Airport"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CostSheet" ADD CONSTRAINT "CostSheet_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "Batch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalePrice" ADD CONSTRAINT "SalePrice_gradeId_fkey" FOREIGN KEY ("gradeId") REFERENCES "FuelGrade"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalePrice" ADD CONSTRAINT "SalePrice_airportId_fkey" FOREIGN KEY ("airportId") REFERENCES "Airport"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalePrice" ADD CONSTRAINT "SalePrice_airlineId_fkey" FOREIGN KEY ("airlineId") REFERENCES "Airline"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Operation" ADD CONSTRAINT "Operation_airportId_fkey" FOREIGN KEY ("airportId") REFERENCES "Airport"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Operation" ADD CONSTRAINT "Operation_gradeId_fkey" FOREIGN KEY ("gradeId") REFERENCES "FuelGrade"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Operation" ADD CONSTRAINT "Operation_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "Owner"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Operation" ADD CONSTRAINT "Operation_tankId_fkey" FOREIGN KEY ("tankId") REFERENCES "Tank"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Operation" ADD CONSTRAINT "Operation_airlineId_fkey" FOREIGN KEY ("airlineId") REFERENCES "Airline"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Operation" ADD CONSTRAINT "Operation_counterAirportId_fkey" FOREIGN KEY ("counterAirportId") REFERENCES "Airport"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Operation" ADD CONSTRAINT "Operation_counterOwnerId_fkey" FOREIGN KEY ("counterOwnerId") REFERENCES "Owner"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Operation" ADD CONSTRAINT "Operation_wagonId_fkey" FOREIGN KEY ("wagonId") REFERENCES "Wagon"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Operation" ADD CONSTRAINT "Operation_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Operation" ADD CONSTRAINT "Operation_correctsId_fkey" FOREIGN KEY ("correctsId") REFERENCES "Operation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OpeningBalance" ADD CONSTRAINT "OpeningBalance_airportId_fkey" FOREIGN KEY ("airportId") REFERENCES "Airport"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OpeningBalance" ADD CONSTRAINT "OpeningBalance_gradeId_fkey" FOREIGN KEY ("gradeId") REFERENCES "FuelGrade"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OpeningBalance" ADD CONSTRAINT "OpeningBalance_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "Owner"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConsumptionHistory" ADD CONSTRAINT "ConsumptionHistory_airportId_fkey" FOREIGN KEY ("airportId") REFERENCES "Airport"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConsumptionHistory" ADD CONSTRAINT "ConsumptionHistory_gradeId_fkey" FOREIGN KEY ("gradeId") REFERENCES "FuelGrade"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConsumptionHistory" ADD CONSTRAINT "ConsumptionHistory_airlineId_fkey" FOREIGN KEY ("airlineId") REFERENCES "Airline"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TankMeasurement" ADD CONSTRAINT "TankMeasurement_tankId_fkey" FOREIGN KEY ("tankId") REFERENCES "Tank"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TankMeasurement" ADD CONSTRAINT "TankMeasurement_airportId_fkey" FOREIGN KEY ("airportId") REFERENCES "Airport"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TankCalibration" ADD CONSTRAINT "TankCalibration_tankId_fkey" FOREIGN KEY ("tankId") REFERENCES "Tank"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CorrectionRequest" ADD CONSTRAINT "CorrectionRequest_operationId_fkey" FOREIGN KEY ("operationId") REFERENCES "Operation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DayApproval" ADD CONSTRAINT "DayApproval_airportId_fkey" FOREIGN KEY ("airportId") REFERENCES "Airport"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DayApproval" ADD CONSTRAINT "DayApproval_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MonthClose" ADD CONSTRAINT "MonthClose_airportId_fkey" FOREIGN KEY ("airportId") REFERENCES "Airport"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

