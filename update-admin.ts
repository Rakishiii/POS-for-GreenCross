import { PrismaClient } from '@prisma/client'
import crypto from 'crypto'

const prisma = new PrismaClient()

function hashPassword(password: string) {
  const salt = crypto.randomBytes(16).toString('hex')
  const hash = crypto.pbkdf2Sync(password, salt, 120000, 64, 'sha512').toString('hex')
  return `${salt}:${hash}`
}

async function updateAdminAccount() {
  try {
    const updated = await prisma.user.updateMany({
      where: { role: 'Admin' },
      data: {
        email: 'myrie@gmail.com',
        password_hash: hashPassword('juliaseana'),
      },
    })

    console.log(`Updated ${updated.count} admin account(s)`)
    console.log('Email: myrie@gmail.com')
    console.log('Password: juliaseana')
  } catch (error) {
    console.error('Error updating admin account:', error)
  } finally {
    await prisma.$disconnect()
  }
}

updateAdminAccount()
