import prisma from "../config/prisma.js";

type CreateHolidayInput = {
  title: string;
  date: string;
  category?: string;
  isMandatory?: boolean;
  description?: string;
};

export const createHoliday = async (data: CreateHolidayInput) => {
  const date = new Date(data.date);
  const year = date.getFullYear();

  const existing = await prisma.holiday.findFirst({
    where: { title: data.title, date },
  });

  if (existing) {
    throw new Error("Holiday with this title and date already exists");
  }

  return prisma.holiday.create({
    data: {
      title: data.title,
      date,
      category: (data.category as any) ?? "NATIONAL",
      isMandatory: data.isMandatory ?? true,
      description: data.description,
      year,
    },
  });
};

export const getHolidays = async (year?: number) => {
  return prisma.holiday.findMany({
    where: year ? { year } : undefined,
    orderBy: { date: "asc" },
  });
};

export const getHolidayById = async (id: string) => {
  return prisma.holiday.findUnique({ where: { id } });
};

export const updateHoliday = async (
  id: string,
  data: Partial<CreateHolidayInput>
) => {
  const holiday = await prisma.holiday.findUnique({ where: { id } });

  if (!holiday) {
    throw new Error("Holiday not found");
  }

  const date = data.date ? new Date(data.date) : undefined;
  const year = date ? date.getFullYear() : undefined;

  return prisma.holiday.update({
    where: { id },
    data: {
      title: data.title,
      date,
      category: data.category as any,
      isMandatory: data.isMandatory,
      description: data.description,
      year,
    },
  });
};

export const deleteHoliday = async (id: string) => {
  const holiday = await prisma.holiday.findUnique({ where: { id } });

  if (!holiday) {
    throw new Error("Holiday not found");
  }

  await prisma.holiday.delete({ where: { id } });
  return holiday;
};
