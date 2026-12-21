const transactionModel = require("../models/transaction.model.js")
const ledgerModel = require("../models/ledger.model")
const emailService = require("../services/email.service")
const accountModel = require("../models/account.model")
const mongoose = require("mongoose")
/**
 * - Create a new transaction
 * THE 10-STEP TRANSFER FLOW:clear
     * 1. Validate request
     * 2. Validate idempotency key
     * 3. Check account status
     * 4. Derive sender balance from ledger
     * 5. Create transaction (PENDING)
     * 6. Create DEBIT ledger entry
     * 7. Create CREDIT ledger entry
     * 8. Mark transaction COMPLETED
     * 9. Commit MongoDB session
     * 10. Send email notification
 */

async function createTransaction(req, res) {
     /**
      * 1. validate request
      */
    const { fromAccount, toAccount, amount, idempotencyKey} = req.body

    if(!fromAccount || !toAccount || !amount || !idempotencyKey) 
      res.status(400).json({
       message: "FromAccount , toAccount, amount and idempotency is required "
    })


const fromUserAccount = await accountModel.findOne({
    _id: fromAccount,
})
const toUserAccount = await accountModel.findOne({
    _id: toAccount,
})
if(!fromUserAccount || !toUserAccount) {
    return res.status(400).json({
        message: "Invalid fromAccount or to Account"
    })
}

/**
 * 2. validate idempotency key
 */
 const isTransactionAlreadyExists = await transactionModel.findOne({
     idempotencyKey: idempotencyKey
 })

 if(isTransactionAlreadyExists){
    if(isTransactionAlreadyExists.status === "COMPLETED"){
      return res.status(200).json({
            message: "Transaction already processed",
            transaction: isTransactionAlreadyExists
        })
    }

    if(isTransactionAlreadyExists.status === "PENDING"){
       return res.status(200).json({
            message: "Transaction still pending",
        })
    }

    if(isTransactionAlreadyExists.status === "FAILED"){
       return res.status(500).json({
            message: "Transaction failed , pls retry",
        })
    }

    if(isTransactionAlreadyExists.status === "REVERSED"){
       return res.status(500).json({
            message: "Transaction was reversed , pls retry",
        })
    }
}
    
    /**
     * 3. check account status
     */
    if(fromUserAccount.status !== "ACTIVE" || toUserAccount.status !== "ACTIVE"){
      return res.status(400).json({
        message: "both fromAccount and toAccount must be active to process transaction"
      }) 
    }

    /**
     * 4. derive sender balance from ledger
     */
    const balance = await fromUserAccount.getBalance();

    if(balance < amount){
        return res.status(400).json({
            message: `Insufficient balance. current balance is ${balance}. Requested amount is ${amount}`
        })
    }

    /**
     * 5. create transaction (PENDING)
     */
    let transaction;
    try{
    const session = await mongoose.startSession()
    session.startTransaction()

        transaction = (await transactionModel.create([{
        fromAccount,
        toAccount,
        amount,
        idempotencyKey,
        status: "PENDING"
    }], {session})) [0 ]

    const debitLedgerEntry = await ledgerModel.create([{
        account: fromAccount,
        amount: amount,
        transaction: transaction._id,
        type: "DEBIT"
    }], { session })

    await (()=> {
        return new Promise((resolve) =>setTimeout(resolve, 10*1000))
    }) ()

    const creditLedgerEntry = await ledgerModel.create([{
        account: toAccount,
        amount: amount,
        transaction: transaction._id,
        type: "CREDIT"
    }], { session })

   await transactionModel.findOneAndUpdate(
    { _id: transaction._id },
    { status: "COMPLETED" },
    { session }
   )

    await session.commitTransaction()
    session.endSession()   
    }
    catch(err) {
        return res.status(400).json({
            message: "transaction is pending due to some issue , please retry after sometime"
        })
    }
    /**
     * 10. Send email notification
     */

    await emailService.sendTransactionEmail(req.user.email, req.user.name, amount, toAccount)

    return res.status(201).json({
        message: "transaction completed successfully",
        transaction: transaction
    })
 
}

async function createInitialFundsTransaction(req, res) {
    const { toAccount, amount, idempotencyKey  } = req.body

    if(!toAccount || !amount || !idempotencyKey) {
        return res.status(400).json({
            message: "toAccount, amount and idempotencyKey are required"
        })
    }

    const toUserAccount = await accountModel.findOne({
        _id: toAccount,   
    })

    if(!toUserAccount) {
        return res.status(400).json({
            message: "Inavalid toAccount"
        })
    }

    const fromUserAccount = await accountModel.findOne({
        user: req.user._id
    })

    if(!fromUserAccount) {
        return res.status(400).json({
            message: "system user account not found"
        })
    }
    const session = await mongoose.startSession()
    session.startTransaction()

    const transaction = new transactionModel({
        fromAccount: fromUserAccount._id,
        toAccount,
        amount,
        idempotencyKey,
        status: "PENDING"
    })

    const debitLedgerEntry = await ledgerModel.create([{
        account: fromUserAccount._id,
        amount: amount,
        transaction: transaction._id,
        type: "DEBIT"
    }], { session })

    const creditLedgerEntry = await ledgerModel.create([{
        account: toAccount,
        amount: amount,
        transaction: transaction._id,
        type: "CREDIT"
    }],{ session })

    transaction.status = "COMPLETED"
    await transaction.save({ session })

    await session.commitTransaction()
    session.endSession()   

    return res.status(201).json({
        message: "initial funds transaction completed successfully",
        transaction: transaction
    })
}

module.exports = { createTransaction, createInitialFundsTransaction }
