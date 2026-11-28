const mongoose = require('mongoose');
const schema = new mongoose.Schema({
  name: { type: String, trim: true, maxlength: 120, default: '' },
  email: { type: String, trim: true, lowercase: true, maxlength: 180, required: true },
  category: { type: String, enum: ['Fake job','Request for payment','Suspicious employer','Misleading salary','Fraudulent contact details','Suspicious worker or service provider','Payment or transaction issue','Harassment or abuse','Account problem','Other'], required: true },
  details: { type: String, trim: true, minlength: 10, maxlength: 2000, required: true },
  status: { type: String, enum: ['new','reviewing','resolved','dismissed'], default: 'new', index: true },
  adminNote: { type: String, trim: true, maxlength: 1500, default: '' },
  history: [{ status: String, note: String, at: { type: Date, default: Date.now } }]
}, { timestamps: true });
schema.index({ createdAt: -1, status: 1 });
module.exports = mongoose.model('ProblemReport', schema);
