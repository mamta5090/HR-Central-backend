import prisma from "../config/prisma.js";

export const createDesignation = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { name, description, departmentId } = req.body;

    if (!name) {
      res.status(400).json({
        success: false,
        message: "Designation name is required",
      });
      return;
    }

    const existingDesignation =
      await prisma.designation.findFirst({
        where: {
          name: name.trim(),
        },
      });

    if (existingDesignation) {
      res.status(409).json({
        success: false,
        message: "Designation already exists",
      });
      return;
    }

    const designation =
      await prisma.designation.create({
        data: {
          name: name.trim(),
          description: description || null,
          departmentId: departmentId || null,
        },
      });

    res.status(201).json({
      success: true,
      message: "Designation created successfully",
      designation,
    });
 } catch (error) {
  console.error("Create designation error:", error);

  res.status(500).json({
    success: false,
    message: "Failed to create designation",
    error: error instanceof Error ? error.message : error,
  });
}
};

export const getDesignations = async (
  _req: Request,
  res: Response
): Promise<void> => {
  try {
    const designations =
      await prisma.designation.findMany({
        orderBy: {
          createdAt: "desc",
        },
      });

    res.status(200).json({
      success: true,
      designations,
    });
  } catch (error) {
    console.error("Get designations error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to fetch designations",
    });
  }
};