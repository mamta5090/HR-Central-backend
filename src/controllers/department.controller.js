//import prisma from "../config/prisma.js";
import prisma from "../config/prisma.js";
//const prisma = new PrismaClient();

export const createDepartment = async (req, res) => {
    try {
        const { name, description } = req.body;

        if (!name) {
            return res.status(400).json({
                success: false,
                message: "department name is required"
            })
        }
        const existingDepartment = await prisma.department.findUnique({
            where: {
                name,
            },
        });
        return res.status(500).json({
            success: false,
            message: "department already exists"
        });

        const department = await prisma.department.create({
            data: {
                name,
                description,
            },
        });
        res.status(200).json({
            success: true,
            message: "department created successfully",
            data: department,
        });
    } catch (error) {
        console.log(error);
        return res.status(500).json({
            success: false,
            message: "internal server error"
        });
    }

}

export const getDepartments = async (req, res) => {
    try {
        const departments = await prisma.department.findMany({
            orderBy: {
                createdAt: "desc",
            }
        });
        return res.status(200).json({
            success: true,
            message: "departments fetched successfully",
            departments,
        })
    } catch (error) {
        console.log(error);
        return res.status(500).json({
            success: false,
            message: "internal server error"
        })
    }
};

export const getDepartmentById = async (req, res) => {
    try {
        const { id } = req.params;
        const department = await prisma.department.findUnique({
            where: {
                id,
            },
        });

        if (!department) {
            return res.status(400).json({
                success: false,
                message: "department not found",
            })
        }

        return res.status(200).json({
            success: true,
            department,
        })
    } catch (error) {
        console.error("Get department error", error);
        return res.status(500).json({
            success: false,
            message: "internal server error",
        });
    }
};

export const updateDepartment = async (req, res) => {
    try {
        const { id } = req.params;
        const { name, description, status } = req.body;

        const department = await department.update({
            where: { id },
            data: {
                name,
                description,
                status,
            }
        });
        if (!department) {
            return res.status(404).json({
                success: false,
                message: "department not found"
            })
        }
        return res.status(200).json({
            status: true,
            message: "department updated successfully",
            department,
        });
    } catch (error) {
        console.log("Update department error", error);
        return res.status(500).json({
            success: false,
            message: "internal server error",
        })
    }
}

export const deleteDepartment = async (req, res) => {
    try {
        const { id } = req.params;
        const department = await prisma.delete({
            where: {
                id,
            }
        })
        return res.status(200).json({
            success: true,
            message: "department deleted successfully",
            department,
        })
    } catch (error) {
        console.log("Delete department error", error);
        return res.status(500).json({
            success: false,
            message: "internal server error",
        })
    }
}