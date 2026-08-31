import type { Request, Response } from "express";
import {
  createHoliday,
  getHolidays,
  getHolidayById,
  updateHoliday,
  deleteHoliday,
} from "../services/holiday.service.js";

export const createHolidayController = async (req: Request, res: Response): Promise<void> => {
  try {
    const { title, date, category, isMandatory, description } = req.body;

    if (!title || !date) {
      res.status(400).json({ success: false, message: "title and date are required" });
      return;
    }

    const holiday = await createHoliday({ title, date, category, isMandatory, description });

    res.status(201).json({ success: true, message: "Holiday created successfully", data: holiday });
  } catch (error: any) {
    console.error("CREATE HOLIDAY ERROR:", error);
    res.status(400).json({ success: false, message: error.message || "Failed to create holiday" });
  }
};

export const getHolidaysController = async (req: Request, res: Response): Promise<void> => {
  try {
    const year = req.query.year ? Number(req.query.year) : undefined;

    if (year && Number.isNaN(year)) {
      res.status(400).json({ success: false, message: "Invalid year" });
      return;
    }

    const data = await getHolidays(year);
    res.json({ success: true, data });
  } catch (error) {
    console.error("GET HOLIDAYS ERROR:", error);
    res.status(500).json({ success: false, message: "Failed to fetch holidays" });
  }
};

export const getHolidayController = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = req.params.id as string;
    const data = await getHolidayById(id);

    if (!data) {
      res.status(404).json({ success: false, message: "Holiday not found" });
      return;
    }

    res.json({ success: true, data });
  } catch (error) {
    console.error("GET HOLIDAY ERROR:", error);
    res.status(500).json({ success: false, message: "Failed to fetch holiday" });
  }
};

export const updateHolidayController = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = req.params.id as string;
    const data = await updateHoliday(id, req.body);
    res.json({ success: true, message: "Holiday updated successfully", data });
  } catch (error: any) {
    console.error("UPDATE HOLIDAY ERROR:", error);
    res.status(400).json({ success: false, message: error.message || "Failed to update holiday" });
  }
};

export const deleteHolidayController = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = req.params.id as string;
    const data = await deleteHoliday(id);
    res.json({ success: true, message: "Holiday deleted successfully", data });
  } catch (error: any) {
    console.error("DELETE HOLIDAY ERROR:", error);
    res.status(400).json({ success: false, message: error.message || "Failed to delete holiday" });
  }
};
