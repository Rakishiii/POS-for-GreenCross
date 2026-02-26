import { prisma } from '@/lib/prisma'
import { NextRequest, NextResponse } from 'next/server'

export async function PUT(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const data = await request.json()
    const id = parseInt(params.id)

    // Get old data first
    const oldMedicine = await prisma.medicine.findUnique({ where: { id } })
    if (!oldMedicine) {
      return NextResponse.json({ error: 'Medicine not found' }, { status: 404 })
    }

    // Update medicine
    const medicine = await prisma.medicine.update({
      where: { id },
      data: {
        medicine_name: data.medicine_name,
        generic_name: data.generic_name,
        dosage_form: data.dosage_form,
        strength: data.strength,
        selling_price: data.selling_price,
        quantity_in_stock: data.quantity_in_stock,
        expiry_date: new Date(data.expiry_date),
        reorder_level: data.reorder_level,
        requires_prescription: data.requires_prescription,
      },
    })

    // Log the changes
    const changes: any = {}
    if (oldMedicine.medicine_name !== data.medicine_name) changes.medicine_name = { old: oldMedicine.medicine_name, new: data.medicine_name }
    if (oldMedicine.generic_name !== data.generic_name) changes.generic_name = { old: oldMedicine.generic_name, new: data.generic_name }
    if (oldMedicine.dosage_form !== data.dosage_form) changes.dosage_form = { old: oldMedicine.dosage_form, new: data.dosage_form }
    if (oldMedicine.strength !== data.strength) changes.strength = { old: oldMedicine.strength, new: data.strength }
    if (oldMedicine.selling_price !== data.selling_price) changes.selling_price = { old: oldMedicine.selling_price, new: data.selling_price }
    if (oldMedicine.quantity_in_stock !== data.quantity_in_stock) changes.quantity_in_stock = { old: oldMedicine.quantity_in_stock, new: data.quantity_in_stock }
    if (oldMedicine.reorder_level !== data.reorder_level) changes.reorder_level = { old: oldMedicine.reorder_level, new: data.reorder_level }
    if (oldMedicine.requires_prescription !== data.requires_prescription) changes.requires_prescription = { old: oldMedicine.requires_prescription, new: data.requires_prescription }

    if (Object.keys(changes).length > 0) {
      await prisma.medicineAuditLog.create({
        data: {
          medicine_id: id,
          medicine_name: medicine.medicine_name,
          action: 'EDIT',
          user_type: 'pharmacist',
          changes: JSON.stringify(changes)
        }
      })
    }

    return NextResponse.json(medicine)
  } catch (error) {
    return NextResponse.json({ error: 'Failed to update medicine' }, { status: 500 })
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const id = parseInt(params.id)

    // Get medicine details before deleting
    const medicine = await prisma.medicine.findUnique({ where: { id } })
    if (!medicine) {
      return NextResponse.json({ error: 'Medicine not found' }, { status: 404 })
    }

    // Log deletion with all details
    await prisma.medicineAuditLog.create({
      data: {
        medicine_id: id,
        medicine_name: medicine.medicine_name,
        action: 'DELETE',
        user_type: 'pharmacist',
        changes: JSON.stringify({
          deleted_medicine: {
            name: medicine.medicine_name,
            generic_name: medicine.generic_name,
            dosage_form: medicine.dosage_form,
            strength: medicine.strength,
            selling_price: medicine.selling_price,
            quantity_in_stock: medicine.quantity_in_stock,
            expiry_date: medicine.expiry_date,
            reorder_level: medicine.reorder_level,
            requires_prescription: medicine.requires_prescription
          }
        })
      }
    })

    // Delete the medicine
    await prisma.medicine.delete({
      where: { id },
    })

    return NextResponse.json({ success: true })
  } catch (error) {
    return NextResponse.json({ error: 'Failed to delete medicine' }, { status: 500 })
  }
}
