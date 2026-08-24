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
    const designations = await prisma.designation.findMany({
      orderBy: {
        createdAt: "desc",
      },
      include: {
        department: {
          select: {
            id: true,
            name: true,
          },
        },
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

export const updateDesignation = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const id = req.params.id as string;

    const {
      name,
      description,
      departmentId,
    } = req.body;

    // Validate name
    if (!name || !name.trim()) {
      res.status(400).json({
        success: false,
        message: "Designation name is required",
      });
      return;
    }

    // Check designation exists
    const existingDesignation =
      await prisma.designation.findUnique({
        where: {
          id,
        },
      });

    if (!existingDesignation) {
      res.status(404).json({
        success: false,
        message: "Designation not found",
      });
      return;
    }

    // Check duplicate name
    const duplicateDesignation =
      await prisma.designation.findFirst({
        where: {
          name: name.trim(),

          // Don't compare the designation with itself
          NOT: {
            id,
          },
        },
      });

    if (duplicateDesignation) {
      res.status(409).json({
        success: false,
        message: "Designation already exists",
      });
      return;
    }

    // If departmentId is provided, check department exists
    if (departmentId) {
      const department =
        await prisma.department.findUnique({
          where: {
            id: departmentId,
          },
        });

      if (!department) {
        res.status(404).json({
          success: false,
          message: "Department not found",
        });
        return;
      }
    }

    // Update designation
    const designation =
      await prisma.designation.update({
        where: {
          id,
        },
        data: {
          name: name.trim(),

          description:
            description?.trim() || null,

          departmentId:
            departmentId || null,
        },
      });

    res.status(200).json({
      success: true,
      message: "Designation updated successfully",
      designation,
    });
  } catch (error) {
    console.error(
      "Update designation error:",
      error
    );

    res.status(500).json({
      success: false,
      message: "Failed to update designation",
      error:
        error instanceof Error
          ? error.message
          : error,
    });
  }
};


/* =========================================================
   DELETE DESIGNATION
========================================================= */

export const deleteDesignation = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const id = req.params.id as string;

    // Check designation exists
    const existingDesignation =
      await prisma.designation.findUnique({
        where: {
          id,
        },
      });

    if (!existingDesignation) {
      res.status(404).json({
        success: false,
        message: "Designation not found",
      });
      return;
    }

    // Delete designation
    await prisma.designation.delete({
      where: {
        id,
      },
    });

    res.status(200).json({
      success: true,
      message: "Designation deleted successfully",
    });
  } catch (error) {
    console.error(
      "Delete designation error:",
      error
    );

    res.status(500).json({
      success: false,
      message: "Failed to delete designation",
      error:
        error instanceof Error
          ? error.message
          : error,
    });
  }
};